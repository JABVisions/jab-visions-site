"use client";

import { useCallback, useEffect, useState } from "react";
import { DEFAULT_APPEARANCE, type Appearance } from "@/lib/anderzone/avatar";
import { LocalTransport } from "@/lib/anderzone/net/local";
import { SupabaseTransport } from "@/lib/anderzone/net/supabase";
import { cleanPeerName, cleanUsername, type ZoneTransport } from "@/lib/anderzone/net/types";
import { openStore, type AnderzoneSave, type AnderzoneStore } from "@/lib/anderzone/store";
import type { KeyValue } from "@/lib/anderzone/store/local";
import { isSupabaseConfigured, supabaseBrowser } from "@/lib/supabase/browser";
import AvatarCreator from "./AvatarCreator";
import type { AnderzoneSettings } from "./Panels";
import World, { type Identity } from "./World";
import styles from "./anderzone.module.css";

const SETTINGS_KEY = "anderzone.settings.v1";
const GUEST_TAG_KEY = "anderzone.guest-tag.v1";
const LOGIN_HREF = "/board/login?next=/anderzone";

type Session = {
  identity: Identity;
  store: AnderzoneStore;
  save: AnderzoneSave;
  transport: ZoneTransport | null;
  cloudUnavailable: boolean;
};

type Phase = "boot" | "gate" | "loading" | "creator" | "world" | "error";

/** localStorage when it is usable, otherwise memory, so a blocked store never crashes the page. */
function deviceStorage(): KeyValue {
  try {
    const storage = window.localStorage;
    storage.getItem(SETTINGS_KEY);
    return storage;
  } catch {
    const memory = new Map<string, string>();
    return { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => void memory.set(key, value) };
  }
}

function loadSettings(): AnderzoneSettings {
  const defaults: AnderzoneSettings = {
    reducedMotion: typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    textScale: 1,
    hiddenPeers: [],
  };
  try {
    const raw = JSON.parse(deviceStorage().getItem(SETTINGS_KEY) ?? "null") as Partial<AnderzoneSettings> | null;
    if (!raw || typeof raw !== "object") return defaults;
    return {
      reducedMotion: typeof raw.reducedMotion === "boolean" ? raw.reducedMotion : defaults.reducedMotion,
      textScale: typeof raw.textScale === "number" && raw.textScale >= 0.8 && raw.textScale <= 1.6 ? raw.textScale : 1,
      hiddenPeers: Array.isArray(raw.hiddenPeers) ? raw.hiddenPeers.filter((id): id is string => typeof id === "string").slice(-200) : [],
    };
  } catch {
    return defaults;
  }
}

function randomId(): string {
  return Math.random().toString(36).slice(2, 10);
}

/** A guest keeps the same name tag on this device between visits. */
function guestName(): string {
  const storage = deviceStorage();
  const saved = storage.getItem(GUEST_TAG_KEY) ?? "";
  const tag = /^[1-9]\d{2}$/.test(saved) ? saved : String(100 + Math.floor(Math.random() * 900));
  if (tag !== saved) {
    try {
      storage.setItem(GUEST_TAG_KEY, tag);
    } catch {
      // The tag still works for this visit.
    }
  }
  return `Guest ${tag}`;
}

export default function AnderzoneApp({ labelFont }: { labelFont: string }) {
  const [phase, setPhase] = useState<Phase>("boot");
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<AnderzoneSettings>({ reducedMotion: false, textScale: 1, hiddenPeers: [] });
  const [configured, setConfigured] = useState(true);

  const updateSettings = useCallback((next: AnderzoneSettings) => {
    setSettings(next);
    try {
      deviceStorage().setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // Settings still apply for this visit.
    }
  }, []);

  const enter = useCallback(async (userId: string | null) => {
    setPhase("loading");
    setError(null);
    const hasSupabase = isSupabaseConfigured();
    try {
      let identity: Identity;
      if (userId) {
        const client = supabaseBrowser();
        const { data } = await client.from("profiles").select("username, display_name").eq("id", userId).maybeSingle();
        const username = cleanUsername(data?.username);
        identity = { id: userId, name: cleanPeerName(data?.display_name || username || "", "Ander"), username, signedIn: true };
      } else {
        identity = { id: `guest-${randomId()}`, name: guestName(), username: null, signedIn: false };
      }

      const opened = await openStore({ userId, client: userId ? supabaseBrowser() : null, storage: deviceStorage() });
      // Guests on the live site play solo. Without Supabase (local development),
      // tabs of one browser see each other instead.
      const transport: ZoneTransport | null = userId ? new SupabaseTransport(supabaseBrowser()) : hasSupabase ? null : new LocalTransport();
      setSession({ identity, store: opened.store, save: opened.save, transport, cloudUnavailable: opened.cloudUnavailable });
      setPhase(opened.save.appearance ? "world" : "creator");
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "ANDERZONE could not load your save.");
      setPhase("error");
    }
  }, []);

  useEffect(() => {
    setSettings(loadSettings());
    const hasSupabase = isSupabaseConfigured();
    setConfigured(hasSupabase);
    if (!hasSupabase) {
      setPhase("gate");
      return;
    }
    let cancelled = false;
    supabaseBrowser()
      .auth.getSession()
      .then(({ data }) => {
        if (cancelled) return;
        const userId = data.session?.user?.id ?? null;
        if (userId) void enter(userId);
        else setPhase("gate");
      })
      .catch(() => {
        if (!cancelled) setPhase("gate");
      });
    return () => {
      cancelled = true;
    };
  }, [enter]);

  const saveFirstAnder = async (appearance: Appearance) => {
    if (!session) return;
    await session.store.saveAppearance(appearance);
    setSession({ ...session, save: { ...session.save, appearance } });
    setPhase("world");
  };

  let saveNote = "";
  if (session) {
    if (session.store.kind === "cloud") saveNote = "Your Ander, Home Pod and Dooboo are saved to your Board account.";
    else if (session.cloudUnavailable)
      saveNote = "Cloud saves are not switched on for this site yet, so your progress is saved on this device only.";
    else saveNote = "Guest mode: your progress is saved on this device only and does not move to an account.";
  }

  const rootStyle = { "--az-scale": settings.textScale } as React.CSSProperties;

  return (
    <div className={`${styles.root} ${styles.body}`} style={rootStyle}>
      {(phase === "boot" || phase === "loading") && (
        <div className={styles.screen}>
          <p className={`${styles.display} ${styles.roomName}`} role="status">
            {phase === "boot" ? "Finding the signal..." : "Loading your Ander..."}
          </p>
        </div>
      )}

      {phase === "gate" && (
        <div className={styles.screen}>
          <div className={`${styles.panel} ${styles.card} ${styles.stack}`}>
            <div>
              <span className={styles.tag}>PRE-ALPHA</span>
            </div>
            <h1 className={`${styles.display} ${styles.logo}`}>ANDERZONE&trade;</h1>
            <p style={{ margin: 0 }}>
              A pixel world for Board. Make your Ander, ride Pod Transit to your own Home Pod, furnish it, and adopt a Dooboo.
            </p>
            {configured ? (
              <>
                <a className={`${styles.button} ${styles.primary}`} href={LOGIN_HREF}>
                  Sign in with Board
                </a>
                <button type="button" className={styles.button} onClick={() => void enter(null)}>
                  Play as a guest
                </button>
                <p className={styles.dim} style={{ margin: 0, fontSize: "0.9em" }}>
                  Signed in, you meet other Anders and your save follows your Board account. Guests play solo and save on this device
                  only; guest progress does not move to an account later.
                </p>
              </>
            ) : (
              <>
                <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => void enter(null)}>
                  Enter Anderzone
                </button>
                <p className={styles.dim} style={{ margin: 0, fontSize: "0.9em" }}>
                  Board accounts are not connected here, so you are playing as a guest and saving on this device.
                </p>
              </>
            )}
            <a className={`${styles.button} ${styles.ghost} ${styles.small}`} href="/board">
              Back to Board
            </a>
          </div>
        </div>
      )}

      {phase === "error" && (
        <div className={styles.screen}>
          <div className={`${styles.panel} ${styles.card} ${styles.stack}`} role="alert">
            <h1 className={`${styles.display} ${styles.modalTitle}`}>Could not load your save</h1>
            <p className={styles.error} style={{ margin: 0 }}>
              {error}
            </p>
            <p className={styles.dim} style={{ margin: 0 }}>
              Nothing has been changed. Your save is still where you left it.
            </p>
            <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => window.location.reload()}>
              Try again
            </button>
            <a className={`${styles.button} ${styles.ghost}`} href="/board">
              Back to Board
            </a>
          </div>
        </div>
      )}

      {phase === "creator" && session && (
        <AvatarCreator initial={DEFAULT_APPEARANCE} playerName={session.identity.name} mode="create" onSave={saveFirstAnder} />
      )}

      {phase === "world" && session?.save.appearance && (
        <World
          identity={session.identity}
          store={session.store}
          initial={{ ...session.save, appearance: session.save.appearance }}
          transport={session.transport}
          labelFont={labelFont}
          saveNote={saveNote}
          exitHref={session.identity.signedIn ? "/board/explore" : "/board"}
          dropPadSignInHref={configured && !session.identity.signedIn ? LOGIN_HREF : null}
          settings={settings}
          onSettings={updateSettings}
        />
      )}
    </div>
  );
}
