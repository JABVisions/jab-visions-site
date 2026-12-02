"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { EMOTE_ICON_SIZE, renderEmoteIcon } from "@/lib/anderzone/art/fxArt";
import type { Appearance } from "@/lib/anderzone/avatar";
import { caretakerSpeech, guideSpeech, nestSpeech, type Speech } from "@/lib/anderzone/dialogue";
import type { Dooboo, DoobooTraits } from "@/lib/anderzone/dooboo";
import { EMOTES, type EmoteId } from "@/lib/anderzone/emotes";
import type { NetStatus, World as GameWorld, WorldScene } from "@/lib/anderzone/game";
import type { PeerInfo, ZoneTransport } from "@/lib/anderzone/net/types";
import {
  History,
  addItem,
  findFreeSpot,
  layoutsEqual,
  moveItem,
  newItemId,
  removeItem,
  rotateItem,
  type PodItem,
  type PodLayout,
} from "@/lib/anderzone/pod";
import { QUEST_STEPS, completeStep, currentStep, questComplete, type Progress } from "@/lib/anderzone/quest";
import { POD_ROOM, type Interactable } from "@/lib/anderzone/rooms";
import type { AnderzoneSave, AnderzoneStore, PodState } from "@/lib/anderzone/store";
import AvatarCreator from "./AvatarCreator";
import Joystick from "./Joystick";
import { AdoptionPanel, DoobooCard, PlayerCard, SettingsPanel, SpeechBox, type AnderzoneSettings } from "./Panels";
import PixelCanvas from "./PixelCanvas";
import PodEditor from "./PodEditor";
import styles from "./anderzone.module.css";

export type Identity = {
  id: string;
  name: string;
  username: string | null;
  signedIn: boolean;
};

type Props = {
  identity: Identity;
  store: AnderzoneStore;
  initial: AnderzoneSave & { appearance: Appearance };
  transport: ZoneTransport | null;
  labelFont: string;
  saveNote: string;
  exitHref: string;
  settings: AnderzoneSettings;
  onSettings(next: AnderzoneSettings): void;
};

type RoomInfo = { id: string; name: string; shared: boolean };

type ModalState =
  | null
  | { type: "speech"; speech: Speech; after?: () => void }
  | { type: "adopt"; variety: string }
  | { type: "dooboo" }
  | { type: "peer"; peer: PeerInfo }
  | { type: "settings" }
  | { type: "ander" };

type BuildState = {
  draft: PodLayout;
  selectedId: string | null;
  /** Version of the saved pod this edit started from. */
  baseVersion: number;
  saving: boolean;
  error: string | null;
  conflict: PodState | null;
};

function errorText(problem: unknown, fallback: string): string {
  return problem instanceof Error && problem.message ? problem.message : fallback;
}

export default function World({ identity, store, initial, transport, labelFont, saveNote, exitHref, settings, onSettings }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<WorldScene | null>(null);
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);

  const [appearance, setAppearance] = useState<Appearance>(initial.appearance);
  const [progress, setProgress] = useState<Progress>(initial.progress);
  const progressRef = useRef(progress);
  const [pod, setPod] = useState<PodState>(initial.pod);
  const [dooboo, setDooboo] = useState<Dooboo | null>(initial.dooboo);

  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [net, setNet] = useState<{ count: number; status: NetStatus }>({ count: 0, status: "solo" });
  const [modal, setModal] = useState<ModalState>(null);
  const [build, setBuild] = useState<BuildState | null>(null);
  const historyRef = useRef<History<PodLayout> | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [emotesOpen, setEmotesOpen] = useState(false);
  const [careBusy, setCareBusy] = useState(false);
  const [touch, setTouch] = useState(false);

  const say = useCallback((message: string) => setToast(message), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3600);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const query = window.matchMedia("(pointer: coarse)");
    const update = () => setTouch(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  // --- Quest -----------------------------------------------------------------

  const completeQuest = (stepId: string) => {
    const next = completeStep(progressRef.current, stepId);
    if (next === progressRef.current) return;
    progressRef.current = next;
    setProgress(next);
    const step = QUEST_STEPS.find((entry) => entry.id === stepId);
    say(questComplete(next) ? "Welcome tour complete. You are officially an Ander!" : `Done: ${step?.title ?? "quest step"}`);
    store.saveProgress(next).catch((problem) => say(errorText(problem, "Could not save your progress.")));
  };

  // --- Build mode --------------------------------------------------------------

  const endBuild = (items: PodLayout) => {
    historyRef.current = null;
    setBuild(null);
    const scene = sceneRef.current;
    scene?.setBuildMode(false);
    scene?.setPodLayout(items);
    scene?.setBottomInset(0);
  };

  const startBuild = () => {
    historyRef.current = new History<PodLayout>(pod.items);
    setBuild({ draft: pod.items, selectedId: null, baseVersion: pod.version, saving: false, error: null, conflict: null });
    setEmotesOpen(false);
    sceneRef.current?.setBuildMode(true);
  };

  /** Commit an edit to the draft. A null layout means the edit was not allowed. */
  const applyEdit = (next: PodLayout | null, refusal: string, selectedId?: string | null): boolean => {
    const scene = sceneRef.current;
    if (!build || !historyRef.current) return false;
    if (!next) {
      say(refusal);
      scene?.setPodLayout(build.draft);
      return false;
    }
    historyRef.current.push(next);
    const selection = selectedId === undefined ? build.selectedId : selectedId;
    setBuild({ ...build, draft: next, selectedId: selection, error: null });
    scene?.setPodLayout(next);
    scene?.selectItem(selection);
    return true;
  };

  const placeNew = (furnitureId: string, rot: PodItem["rot"], near: { x: number; y: number }) => {
    if (!build) return;
    const spot = findFreeSpot(build.draft, furnitureId, rot, near);
    if (!spot) {
      say("No free space for that. Move or remove something first.");
      return;
    }
    const item: PodItem = { id: newItemId(), furnitureId, x: spot.x, y: spot.y, rot };
    applyEdit(addItem(build.draft, item), "That piece does not fit.", item.id);
  };

  const stepHistory = (direction: "undo" | "redo") => {
    const history = historyRef.current;
    if (!build || !history) return;
    const layout = direction === "undo" ? history.undo() : history.redo();
    if (!layout) return;
    const selectedId = layout.some((item) => item.id === build.selectedId) ? build.selectedId : null;
    setBuild({ ...build, draft: layout, selectedId, error: null });
    sceneRef.current?.setPodLayout(layout);
    sceneRef.current?.selectItem(selectedId);
  };

  const savePod = async (expectedVersion: number) => {
    if (!build || build.saving) return;
    const draft = build.draft;
    setBuild({ ...build, saving: true, error: null, conflict: null });
    try {
      const result = await store.savePod(expectedVersion, draft);
      if (result.ok) {
        const addedSomething = draft.some((item) => !pod.items.some((saved) => saved.id === item.id));
        setPod(result.pod);
        endBuild(result.pod.items);
        say("Home Pod saved.");
        if (addedSomething) completeQuest("place_furniture");
      } else {
        // Nothing was written. Keep the draft and let the player choose.
        setBuild((current) => current && { ...current, saving: false, conflict: result.pod });
      }
    } catch (problem) {
      setBuild((current) => current && { ...current, saving: false, error: errorText(problem, "Could not save your Home Pod.") });
    }
  };

  const takeTheirs = () => {
    if (!build?.conflict) return;
    const theirs = build.conflict;
    setPod(theirs);
    historyRef.current = new History<PodLayout>(theirs.items);
    setBuild({ draft: theirs.items, selectedId: null, baseVersion: theirs.version, saving: false, error: null, conflict: null });
    sceneRef.current?.setPodLayout(theirs.items);
    sceneRef.current?.selectItem(null);
  };

  const dirty = build ? !layoutsEqual(build.draft, pod.items) : false;

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // --- World events ------------------------------------------------------------

  const speak = (speech: Speech, after?: () => void) => setModal({ type: "speech", speech, after });

  const onInteract = (thing: Interactable) => {
    const action = thing.action;
    if (action.type === "dialog") {
      speak({ speaker: action.speaker, lines: action.lines });
    } else if (action.type === "npc") {
      if (action.npcId === "bb") {
        speak(guideSpeech(progressRef.current, dooboo, identity.name), () => completeQuest("meet_guide"));
      } else {
        speak(caretakerSpeech(dooboo));
      }
    } else if (dooboo) {
      speak(nestSpeech(action.variety, dooboo));
    } else {
      setModal({ type: "adopt", variety: action.variety });
    }
  };

  // The scene is created once; it reaches the latest handlers through this ref.
  const handlers = {
    onReady: () => setReady(true),
    onRoom: (info: RoomInfo) => {
      setRoom(info);
      setEmotesOpen(false);
      if (info.id === POD_ROOM) completeQuest("visit_pod");
    },
    onPrompt: setPrompt,
    onInteract,
    onDooboo: () => {
      if (dooboo) setModal({ type: "dooboo" });
    },
    onPeerTap: (peer: PeerInfo) => setModal({ type: "peer", peer }),
    onPeers: (count: number, status: NetStatus) => setNet({ count, status }),
    onBuildSelect: (id: string | null) => setBuild((current) => current && { ...current, selectedId: id }),
    onBuildMove: (id: string, x: number, y: number) => {
      if (build) applyEdit(moveItem(build.draft, id, x, y), "That piece does not fit there.", id);
    },
  };
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    let cancelled = false;
    let world: GameWorld | null = null;
    const stage = stageRef.current;

    (async () => {
      try {
        await document.fonts?.load(`12px ${labelFont}`).catch(() => undefined);
        const { createWorld } = await import("@/lib/anderzone/game");
        if (cancelled || !stage) return;
        world = createWorld(stage, {
          fontFamily: labelFont,
          self: {
            id: identity.id,
            name: identity.name,
            username: identity.username,
            appearance: initial.appearance,
            dooboo: initial.dooboo ? { name: initial.dooboo.name, traits: initial.dooboo.traits } : null,
          },
          podLayout: initial.pod.items,
          dooboo: initial.dooboo,
          transport,
          reducedMotion: settings.reducedMotion,
          textScale: settings.textScale,
          hiddenPeers: settings.hiddenPeers,
          questStep: currentStep(initial.progress)?.id ?? null,
          callbacks: {
            onReady: () => handlersRef.current.onReady(),
            onRoom: (info) => handlersRef.current.onRoom(info),
            onPrompt: (label) => handlersRef.current.onPrompt(label),
            onInteract: (thing) => handlersRef.current.onInteract(thing),
            onDooboo: () => handlersRef.current.onDooboo(),
            onPeerTap: (peer) => handlersRef.current.onPeerTap(peer),
            onPeers: (count, status) => handlersRef.current.onPeers(count, status),
            onBuildSelect: (id) => handlersRef.current.onBuildSelect(id),
            onBuildMove: (id, x, y) => handlersRef.current.onBuildMove(id, x, y),
          },
        });
        sceneRef.current = world.scene;
      } catch (problem) {
        if (!cancelled) setBootError(errorText(problem, "The world failed to load."));
      }
    })();

    return () => {
      cancelled = true;
      sceneRef.current = null;
      world?.destroy();
      setReady(false);
    };
    // The world boots once per mount; later changes reach it through the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const blocked = modal !== null;
  useEffect(() => {
    if (ready) sceneRef.current?.setInputEnabled(!blocked);
  }, [ready, blocked]);

  const questStep = currentStep(progress);
  useEffect(() => {
    if (ready) sceneRef.current?.setQuestStep(questStep?.id ?? null);
  }, [ready, questStep?.id]);

  useEffect(() => {
    if (!ready) return;
    sceneRef.current?.setReducedMotion(settings.reducedMotion);
    sceneRef.current?.setTextScale(settings.textScale);
    sceneRef.current?.setHiddenPeers(settings.hiddenPeers);
  }, [ready, settings]);

  const onEditorHeight = useCallback((pixels: number) => sceneRef.current?.setBottomInset(pixels), []);

  // --- Dooboo ------------------------------------------------------------------

  const adopt = async (name: string, traits: DoobooTraits) => {
    const adopted = await store.adoptDooboo(name, traits);
    setDooboo(adopted);
    sceneRef.current?.setDooboo(adopted);
    speak(
      {
        speaker: "Nana Dew",
        lines: [
          `${adopted.name} hops out of the nest and straight to your side. Look at that. Friends already.`,
          `Walk up to ${adopted.name} or tap them any time to pet, play or share a treat.`,
        ],
      },
      () => completeQuest("adopt_dooboo")
    );
  };

  const care = (kind: "pet" | "play" | "treat") => {
    sceneRef.current?.petReact(kind);
    setCareBusy(true);
    store
      .careForDooboo()
      .then((updated) => {
        setDooboo(updated);
        sceneRef.current?.setDooboo(updated);
      })
      .catch((problem) => say(errorText(problem, "Could not save that.")))
      .finally(() => setCareBusy(false));
  };

  const saveAnder = async (next: Appearance) => {
    await store.saveAppearance(next);
    setAppearance(next);
    sceneRef.current?.setAppearance(next);
    setModal(null);
    say("Ander updated.");
  };

  const closeModal = () => {
    const after = modal?.type === "speech" ? modal.after : undefined;
    setModal(null);
    after?.();
  };

  const sendEmote = (id: EmoteId) => {
    sceneRef.current?.emote(id);
    setEmotesOpen(false);
  };

  // --- Render ------------------------------------------------------------------

  let presence = "";
  if (room) {
    if (!room.shared) presence = "Private. Only you are here";
    else if (net.status === "online") presence = net.count === 0 ? "You are the only Ander here" : `${net.count + 1} Anders here`;
    else if (net.status === "connecting") presence = "Connecting...";
    else if (net.status === "offline") presence = "Offline. Other Anders are not shown";
    else presence = identity.signedIn ? "Solo" : "Guest mode. Playing solo";
  }

  const selected = build?.selectedId ? build.draft.find((item) => item.id === build.selectedId) ?? null : null;
  const inPod = room?.id === POD_ROOM;

  return (
    <>
      <div ref={stageRef} className={styles.stage} />

      {!ready && !bootError && (
        <div className={styles.screen}>
          <p className={`${styles.display} ${styles.roomName}`} role="status">
            Tuning the signal...
          </p>
        </div>
      )}
      {bootError && (
        <div className={styles.screen}>
          <div className={`${styles.panel} ${styles.card} ${styles.stack}`} role="alert">
            <h1 className={`${styles.display} ${styles.modalTitle}`}>The world did not load</h1>
            <p className={styles.error}>{bootError}</p>
            <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => window.location.reload()}>
              Reload
            </button>
          </div>
        </div>
      )}

      {ready && modal?.type !== "ander" && (
        <div className={styles.hud}>
          <div className={styles.topLeft}>
            <div className={`${styles.panel} ${styles.roomPill}`}>
              <h1 className={`${styles.display} ${styles.roomName}`}>{room?.name ?? "Anderzone"}</h1>
              <div className={styles.roomMeta} role="status">
                {presence}
              </div>
            </div>
            {questStep && !build && (
              <div className={`${styles.panel} ${styles.quest}`}>
                <div className={styles.questTitle}>
                  Quest {progress.done.length + 1}/{QUEST_STEPS.length}: {questStep.title}
                </div>
                <div>{questStep.hint}</div>
              </div>
            )}
          </div>

          <div className={styles.topRight}>
            <button type="button" className={`${styles.button} ${styles.small}`} onClick={() => setModal({ type: "settings" })}>
              Settings
            </button>
            {dirty ? (
              <button type="button" className={`${styles.button} ${styles.small}`} onClick={() => say("Save or cancel your Build Mode changes first.")}>
                Exit
              </button>
            ) : (
              <a className={`${styles.button} ${styles.small}`} href={exitHref}>
                Exit
              </a>
            )}
          </div>

          {toast && (
            <div className={`${styles.panel} ${styles.toast}`} role="status" aria-live="polite">
              {toast}
            </div>
          )}

          {!build && !modal && (
            <>
              {prompt && (
                <div className={styles.bottomCenter}>
                  <button type="button" className={`${styles.button} ${styles.promptButton}`} onClick={() => sceneRef.current?.interact()}>
                    {!touch && <span className={styles.keycap}>E</span>}
                    {prompt}
                  </button>
                </div>
              )}

              <div className={styles.bottomRight}>
                {emotesOpen && (
                  <div className={`${styles.panel} ${styles.emoteTray}`} role="group" aria-label="Emotes">
                    {EMOTES.map((emote) => (
                      <button
                        key={emote.id}
                        type="button"
                        className={`${styles.button} ${styles.emoteButton}`}
                        onClick={() => sendEmote(emote.id)}
                        aria-label={emote.label}
                        title={emote.label}
                      >
                        <PixelCanvas
                          render={() => renderEmoteIcon(emote.id)}
                          deps={[emote.id]}
                          scale={3}
                          crop={{ x: 0, y: 0, w: EMOTE_ICON_SIZE, h: EMOTE_ICON_SIZE }}
                        />
                      </button>
                    ))}
                  </div>
                )}
                {inPod && (
                  <button type="button" className={`${styles.button} ${styles.primary}`} onClick={startBuild}>
                    Build
                  </button>
                )}
                {dooboo && (
                  <button type="button" className={styles.button} onClick={() => setModal({ type: "dooboo" })}>
                    {dooboo.name}
                  </button>
                )}
                <button
                  type="button"
                  className={`${styles.button} ${styles.pink}`}
                  aria-expanded={emotesOpen}
                  onClick={() => setEmotesOpen((open) => !open)}
                >
                  Emote
                </button>
              </div>

              {touch && <Joystick onMove={(x, y) => sceneRef.current?.setJoystick(x, y)} />}
            </>
          )}

          {build && (
            <PodEditor
              draft={build.draft}
              selected={selected}
              dirty={dirty}
              canUndo={historyRef.current?.canUndo ?? false}
              canRedo={historyRef.current?.canRedo ?? false}
              saving={build.saving}
              error={build.error}
              conflict={build.conflict}
              onAdd={(furnitureId) => placeNew(furnitureId, 0, sceneRef.current?.playerCell ?? { x: 4, y: 4 })}
              onRotate={() => selected && applyEdit(rotateItem(build.draft, selected.id), "There is no room to turn that here.")}
              onDuplicate={() => selected && placeNew(selected.furnitureId, selected.rot, { x: selected.x, y: selected.y })}
              onRemove={() => selected && applyEdit(removeItem(build.draft, selected.id), "That piece is already gone.", null)}
              onDeselect={() => {
                setBuild({ ...build, selectedId: null });
                sceneRef.current?.selectItem(null);
              }}
              onUndo={() => stepHistory("undo")}
              onRedo={() => stepHistory("redo")}
              onSave={() => void savePod(build.baseVersion)}
              onCancel={() => endBuild(pod.items)}
              onKeepMine={() => build.conflict && void savePod(build.conflict.version)}
              onTakeTheirs={takeTheirs}
              onHeight={onEditorHeight}
            />
          )}

          {modal?.type === "speech" && <SpeechBox speaker={modal.speech.speaker} lines={modal.speech.lines} onDone={closeModal} />}
          {modal?.type === "adopt" && <AdoptionPanel initialVariety={modal.variety} onAdopt={adopt} onClose={closeModal} />}
          {modal?.type === "dooboo" && dooboo && <DoobooCard dooboo={dooboo} busy={careBusy} onCare={care} onClose={closeModal} />}
          {modal?.type === "peer" && (
            <PlayerCard
              peer={modal.peer}
              hidden={settings.hiddenPeers.includes(modal.peer.id)}
              onToggleHidden={() => {
                const id = modal.peer.id;
                const hiddenPeers = settings.hiddenPeers.includes(id)
                  ? settings.hiddenPeers.filter((entry) => entry !== id)
                  : [...settings.hiddenPeers, id].slice(-200);
                onSettings({ ...settings, hiddenPeers });
                closeModal();
              }}
              onClose={closeModal}
            />
          )}
          {modal?.type === "settings" && (
            <SettingsPanel
              settings={settings}
              saveNote={saveNote}
              onChange={onSettings}
              onEditAnder={() => (dirty ? say("Save or cancel your Build Mode changes first.") : setModal({ type: "ander" }))}
              onClose={closeModal}
            />
          )}
        </div>
      )}

      {modal?.type === "ander" && (
        <AvatarCreator initial={appearance} playerName={identity.name} mode="edit" onSave={saveAnder} onCancel={() => setModal(null)} />
      )}
    </>
  );
}
