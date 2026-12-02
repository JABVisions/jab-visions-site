"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { DOOBOO_FRAME_H, DOOBOO_FRAME_W, renderDoobooPortrait } from "@/lib/anderzone/art/doobooArt";
import { AVATAR_FRAME_H, AVATAR_FRAME_W, renderAvatarPortrait } from "@/lib/anderzone/art/avatarArt";
import { appearanceKey } from "@/lib/anderzone/avatar";
import {
  BOND_TITLES,
  DOOBOO_EARS,
  DOOBOO_NAME_MAX,
  DOOBOO_PATTERNS,
  DOOBOO_VARIETIES,
  bondTitle,
  cleanDoobooName,
  doobooMood,
  doobooTraitsKey,
  varietyOf,
  type Dooboo,
  type DoobooTraits,
} from "@/lib/anderzone/dooboo";
import type { PeerInfo } from "@/lib/anderzone/net/types";
import PixelCanvas from "./PixelCanvas";
import styles from "./anderzone.module.css";

/** A centred modal. Escape and the scrim close it; focus moves into it on open. */
export function Modal({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className={styles.scrim}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div ref={ref} className={`${styles.panel} ${styles.modal} ${styles.stack}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <div className={`${styles.row} ${styles.spread}`}>
          <h2 className={`${styles.display} ${styles.modalTitle}`}>{title}</h2>
          <button type="button" className={`${styles.button} ${styles.small} ${styles.ghost}`} onClick={onClose} aria-label="Close">
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** NPC and sign text, one line at a time. Click, tap, Space, Enter or E advances. */
export function SpeechBox({ speaker, lines, onDone }: { speaker: string; lines: string[]; onDone(): void }) {
  const [index, setIndex] = useState(0);
  const ref = useRef<HTMLButtonElement>(null);
  const last = index >= lines.length - 1;
  const advance = () => {
    if (last) onDone();
    else setIndex(index + 1);
  };

  useEffect(() => {
    ref.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onDone();
      else if (event.code === "KeyE" && !event.repeat) advance();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <button ref={ref} type="button" className={`${styles.panel} ${styles.speech}`} onClick={advance} aria-live="polite">
      <span className={styles.speaker}>{speaker}</span>
      <p className={styles.speechText}>{lines[index]}</p>
      <span className={styles.speechNext}>{last ? "Close" : `Next (${index + 1}/${lines.length})`}</span>
    </button>
  );
}

function DoobooPortrait({ traits, scale = 5, label }: { traits: DoobooTraits; scale?: number; label: string }) {
  return (
    <PixelCanvas
      render={() => renderDoobooPortrait(traits)}
      deps={[doobooTraitsKey(traits)]}
      scale={scale}
      crop={{ x: 0, y: 0, w: DOOBOO_FRAME_W, h: DOOBOO_FRAME_H }}
      label={label}
    />
  );
}

export function AdoptionPanel({
  initialVariety,
  onAdopt,
  onClose,
}: {
  initialVariety: string;
  onAdopt(name: string, traits: DoobooTraits): Promise<void>;
  onClose(): void;
}) {
  const [traits, setTraits] = useState<DoobooTraits>({ variety: initialVariety, ears: "bat", pattern: "belly" });
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const variety = varietyOf(traits);
  const cleanName = cleanDoobooName(name);

  const adopt = async () => {
    if (!cleanName) {
      setError("Give your Dooboo a name using letters or numbers.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onAdopt(cleanName, traits);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "The adoption did not go through. Try again.");
      setBusy(false);
    }
  };

  return (
    <Modal title="Adopt a Dooboo" onClose={onClose}>
      <div className={styles.row} style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
        <div className={styles.portraitBox}>
          <DoobooPortrait traits={traits} label={`A ${variety.name}`} />
        </div>
        <div className={styles.stack} style={{ gap: "0.3em", minWidth: 0 }}>
          <strong>{variety.name}</strong>
          <span className={styles.dim}>{variety.personality}</span>
          <span>{variety.blurb}</span>
        </div>
      </div>

      <div className={styles.field} role="group" aria-label="Variety">
        <span className={styles.fieldLabel}>Variety</span>
        <div className={styles.chips}>
          {DOOBOO_VARIETIES.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={`${styles.swatch} ${traits.variety === entry.id ? styles.selected : ""}`}
              style={{ background: `#${entry.color.toString(16).padStart(6, "0")}` }}
              aria-label={entry.name}
              aria-pressed={traits.variety === entry.id}
              title={entry.name}
              onClick={() => setTraits({ ...traits, variety: entry.id })}
            />
          ))}
        </div>
      </div>

      <div className={styles.field} role="group" aria-label="Ears">
        <span className={styles.fieldLabel}>Ears</span>
        <div className={styles.chips}>
          {DOOBOO_EARS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={`${styles.button} ${styles.small} ${traits.ears === entry.id ? styles.primary : ""}`}
              aria-pressed={traits.ears === entry.id}
              onClick={() => setTraits({ ...traits, ears: entry.id })}
            >
              {entry.label}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.field} role="group" aria-label="Fur pattern">
        <span className={styles.fieldLabel}>Fur pattern</span>
        <div className={styles.chips}>
          {DOOBOO_PATTERNS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={`${styles.button} ${styles.small} ${traits.pattern === entry.id ? styles.primary : ""}`}
              aria-pressed={traits.pattern === entry.id}
              onClick={() => setTraits({ ...traits, pattern: entry.id })}
            >
              {entry.label}
            </button>
          ))}
        </div>
      </div>

      <label className={styles.field}>
        <span className={styles.fieldLabel}>Name (up to {DOOBOO_NAME_MAX} characters)</span>
        <input
          className={styles.input}
          value={name}
          maxLength={DOOBOO_NAME_MAX}
          autoComplete="off"
          placeholder="Biscuit"
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void adopt();
          }}
        />
      </label>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <p className={styles.dim} style={{ margin: 0, fontSize: "0.85em" }}>
        Your first Dooboo is free. Other players can see its name.
      </p>
      <button type="button" className={`${styles.button} ${styles.pink}`} onClick={adopt} disabled={busy}>
        {busy ? "Adopting..." : cleanName ? `Adopt ${cleanName}` : "Adopt"}
      </button>
    </Modal>
  );
}

const MOOD_TEXT = {
  happy: "Happy and bouncy",
  content: "Content",
  sleepy: "Sleepy. A little attention will perk them up",
} as const;

export function DoobooCard({
  dooboo,
  busy,
  onCare,
  onClose,
}: {
  dooboo: Dooboo;
  busy: boolean;
  onCare(kind: "pet" | "play" | "treat"): void;
  onClose(): void;
}) {
  const variety = varietyOf(dooboo.traits);
  const level = BOND_TITLES.indexOf(bondTitle(dooboo.bond) as (typeof BOND_TITLES)[number]);
  return (
    <Modal title={dooboo.name} onClose={onClose}>
      <div className={styles.row} style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
        <div className={styles.portraitBox}>
          <DoobooPortrait traits={dooboo.traits} label={`${dooboo.name} the ${variety.name}`} />
        </div>
        <div className={styles.stack} style={{ gap: "0.3em", minWidth: 0 }}>
          <strong>{variety.name}</strong>
          <span className={styles.dim}>{variety.personality}</span>
          <span>Mood: {MOOD_TEXT[doobooMood(dooboo.lastCaredAt)]}</span>
          <span>
            Bond: {bondTitle(dooboo.bond)}{" "}
            <span className={styles.pips} aria-hidden="true">
              {BOND_TITLES.map((title, index) => (
                <span key={title} className={`${styles.pip} ${index <= level ? styles.pipOn : ""}`} />
              ))}
            </span>
          </span>
        </div>
      </div>
      <div className={styles.row}>
        <button type="button" className={`${styles.button} ${styles.pink}`} disabled={busy} onClick={() => onCare("pet")}>
          Pet
        </button>
        <button type="button" className={styles.button} disabled={busy} onClick={() => onCare("play")}>
          Play
        </button>
        <button type="button" className={styles.button} disabled={busy} onClick={() => onCare("treat")}>
          Treat
        </button>
      </div>
      <p className={styles.dim} style={{ margin: 0, fontSize: "0.85em" }}>
        Dooboos never get sick or leave. If you are away, yours just naps until you are back.
      </p>
    </Modal>
  );
}

export function PlayerCard({
  peer,
  hidden,
  onToggleHidden,
  onClose,
}: {
  peer: PeerInfo;
  hidden: boolean;
  onToggleHidden(): void;
  onClose(): void;
}) {
  return (
    <Modal title={peer.name} onClose={onClose}>
      <div className={styles.row} style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
        <div className={styles.portraitBox}>
          <PixelCanvas
            render={() => renderAvatarPortrait(peer.appearance)}
            deps={[appearanceKey(peer.appearance)]}
            scale={4}
            crop={{ x: 0, y: 0, w: AVATAR_FRAME_W, h: AVATAR_FRAME_H }}
            label={`${peer.name}'s Ander`}
          />
        </div>
        <div className={styles.stack} style={{ gap: "0.3em", minWidth: 0 }}>
          {peer.username && <span className={styles.dim}>@{peer.username}</span>}
          {peer.dooboo ? <span>Dooboo: {peer.dooboo.name}</span> : <span className={styles.dim}>No Dooboo yet</span>}
        </div>
      </div>
      <div className={styles.row}>
        {peer.username && (
          <a
            className={styles.button}
            href={`/board/profile/${encodeURIComponent(peer.username)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            View Board profile
          </a>
        )}
        <button type="button" className={`${styles.button} ${hidden ? styles.primary : styles.danger}`} onClick={onToggleHidden}>
          {hidden ? "Show this player" : "Hide this player"}
        </button>
      </div>
      <p className={styles.dim} style={{ margin: 0, fontSize: "0.85em" }}>
        Hiding only changes what you see. You can show hidden players again from Settings.
      </p>
    </Modal>
  );
}

/** Shown to a guest who reaches for a Drop Pad: it belongs to a Board account. */
export function DropPadSignIn({ href, onClose }: { href: string; onClose(): void }) {
  return (
    <Modal title="Drop Pad" onClose={onClose}>
      <p style={{ margin: 0 }}>
        Your Drop Pad runs on your Board account. Sign in and your Ander carries Drop Pad OS everywhere: Activity, Bucket Brain, your Work
        Board and Drop Studio, without leaving the world.
      </p>
      <p className={styles.dim} style={{ margin: 0, fontSize: "0.9em" }}>
        Signing in starts your account&apos;s own save. Guest progress stays on this device and does not move over.
      </p>
      <div className={styles.row}>
        <a className={`${styles.button} ${styles.primary}`} href={href}>
          Sign in with Board
        </a>
        <button type="button" className={styles.button} onClick={onClose}>
          Not now
        </button>
      </div>
    </Modal>
  );
}

export type AnderzoneSettings = {
  reducedMotion: boolean;
  textScale: number;
  hiddenPeers: string[];
};

const TEXT_SIZES = [
  { value: 0.9, label: "Small" },
  { value: 1, label: "Medium" },
  { value: 1.2, label: "Large" },
  { value: 1.4, label: "Extra large" },
];

export function SettingsPanel({
  settings,
  saveNote,
  onChange,
  onEditAnder,
  onClose,
}: {
  settings: AnderzoneSettings;
  saveNote: string;
  onChange(next: AnderzoneSettings): void;
  onEditAnder(): void;
  onClose(): void;
}) {
  return (
    <Modal title="Settings" onClose={onClose}>
      <div className={styles.field} role="group" aria-label="Text size">
        <span className={styles.fieldLabel}>Text size</span>
        <div className={styles.chips}>
          {TEXT_SIZES.map((size) => (
            <button
              key={size.value}
              type="button"
              className={`${styles.button} ${styles.small} ${settings.textScale === size.value ? styles.primary : ""}`}
              aria-pressed={settings.textScale === size.value}
              onClick={() => onChange({ ...settings, textScale: size.value })}
            >
              {size.label}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.field}>
        <span className={styles.fieldLabel}>Motion</span>
        <button
          type="button"
          className={`${styles.button} ${settings.reducedMotion ? styles.primary : ""}`}
          aria-pressed={settings.reducedMotion}
          onClick={() => onChange({ ...settings, reducedMotion: !settings.reducedMotion })}
        >
          Reduce motion: {settings.reducedMotion ? "On" : "Off"}
        </button>
        <span className={styles.dim} style={{ fontSize: "0.85em" }}>
          Turns off screen fades, camera easing, bobbing markers and floating hearts.
        </span>
      </div>

      <div className={styles.field}>
        <span className={styles.fieldLabel}>Your Ander</span>
        <button type="button" className={styles.button} onClick={onEditAnder}>
          Change how you look
        </button>
      </div>

      <div className={styles.field}>
        <span className={styles.fieldLabel}>Hidden players</span>
        {settings.hiddenPeers.length ? (
          <button type="button" className={styles.button} onClick={() => onChange({ ...settings, hiddenPeers: [] })}>
            Show all {settings.hiddenPeers.length} hidden
          </button>
        ) : (
          <span className={styles.dim}>Nobody is hidden. Tap a player to hide them.</span>
        )}
      </div>

      <div className={styles.field}>
        <span className={styles.fieldLabel}>Controls</span>
        <span>Move: WASD, arrow keys, tap or click the ground, or the on-screen stick.</span>
        <span>Interact: E, Space, Enter, or the button at the bottom.</span>
      </div>

      <p className={styles.notice} style={{ margin: 0 }}>
        {saveNote}
      </p>
    </Modal>
  );
}
