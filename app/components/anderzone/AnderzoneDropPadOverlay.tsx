"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import BoardClientErrorBoundary from "@/app/components/board/BoardClientErrorBoundary";
import BucketBrainBridge from "@/app/components/board/BucketBrainBridge";
import { ActivityProvider, useActivityChannelOptional } from "@/app/components/board/activity/ActivityProvider";
import { DROP_PAD_ICON_H, DROP_PAD_ICON_W, renderDropPadIcon } from "@/lib/anderzone/art/fxArt";
import { hasKeyboardFocus, isTypingTarget, padKeyAction } from "@/lib/anderzone/dropPadKeys";
import { requestDropDraftSave } from "@/lib/board/dropDrafts";
import type { DropPadApp } from "@/lib/board/dropPadNavBus";
import PixelCanvas from "./PixelCanvas";
import styles from "./anderzone.module.css";

/**
 * Drop Pad OS inside ANDERZONE.
 *
 * This is a frame around Board's own Drop Pad OS, not a second copy of it:
 * the same component the Explore and Work pages mount, inside the same
 * providers the Board layout gives it, signed in as the same account. Board
 * changes to the Drop Pad therefore show up here with no work in this file.
 *
 * What this file owns is only what is specific to the game: the holographic
 * frame, where it sits on screen, and when it opens and closes. It stays
 * mounted while closed, so a space, a search or a Drop Studio session is
 * still there the next time the player takes the Drop Pad out.
 */
const DropPadOS = dynamic(() => import("@/app/components/board/DropPadOS.v3"), {
  ssr: false,
  loading: () => <PadNotice>Starting Drop Pad OS...</PadNotice>,
});

export type DropPadSource = "portable" | "station";

/** Full Board pages that are not Drop Pad OS spaces. They open beside the game so the session keeps running. */
const BOARD_LINKS = [
  { href: "/board/profile", label: "Profile", hint: "Open your Board profile in a new tab" },
  { href: "/board/explore", label: "Explore", hint: "Open Board Explore in a new tab" },
  { href: "/board/options?tab=banking", label: "Banking", hint: "Open Pay Drops banking on Board in a new tab" },
];

/** Docked beside the world on wide screens, a bottom sheet on narrow ones. */
const DOCK_QUERY = "(min-width: 760px)";

type Props = {
  open: boolean;
  source: DropPadSource;
  touch: boolean;
  reducedMotion: boolean;
  onClose(): void;
  /** Called once the overlay code has loaded and mounted. */
  onMounted(): void;
  onUnread(count: number): void;
  /** Screen pixels the open Drop Pad covers on the right and at the bottom, so the world can keep the player in view. */
  onInsets(right: number, bottom: number): void;
};

function PadNotice({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.padNotice} role="status">
      {children}
    </div>
  );
}

function UnreadReporter({ onUnread }: { onUnread(count: number): void }) {
  const count = useActivityChannelOptional()?.unreadCount ?? 0;
  useEffect(() => onUnread(count), [count, onUnread]);
  return null;
}

/** True while something inside the Drop Pad has its own dialog up: Drop Studio (portalled to the page), a viewer, a form. */
function innerDialogOpen(shell: HTMLElement | null): boolean {
  if (document.body.dataset.dropStudioOpen === "1") return true;
  for (const dialog of Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'))) {
    if (dialog !== shell && dialog.getClientRects().length > 0) return true;
  }
  const covers = shell?.querySelectorAll<HTMLElement>(".fixed.inset-0") ?? [];
  for (const cover of Array.from(covers)) {
    if (getComputedStyle(cover).pointerEvents !== "none" && cover.getClientRects().length > 0) return true;
  }
  return false;
}

export default function AnderzoneDropPadOverlay({ open, source, touch, reducedMotion, onClose, onMounted, onUnread, onInsets }: Props) {
  const frameRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  /** The Drop Pad is only started the first time it is taken out. */
  const [started, setStarted] = useState(open);
  const [osOn, setOsOn] = useState(open);
  const [osApp, setOsApp] = useState<DropPadApp>("home");
  const [full, setFull] = useState(false);

  useEffect(() => onMounted(), [onMounted]);

  useEffect(() => {
    if (!open) return;
    setStarted(true);
    setOsOn(true);
  }, [open]);

  // The shell only exists once the Drop Pad has started, which is a render after the first open.
  useEffect(() => {
    if (open && started) shellRef.current?.focus({ preventScroll: true });
  }, [open, started]);

  /** Put the Drop Pad away. Drop Studio is asked to save its work first; nothing is unmounted. */
  const close = useCallback(() => {
    requestDropDraftSave();
    onClose();
  }, [onClose]);

  /** The Drop Pad's own power and lock controls switch it off, so it starts from Home next time. */
  const powerOff = useCallback(() => {
    setOsApp("home");
    setOsOn(false);
    close();
  }, [close]);

  const goHome = useCallback(() => setOsApp("home"), []);

  // Drop Pad OS returns to its Home Space whenever it is re-rendered from above,
  // so the element is kept identical while only this frame around it changes
  // (opening, closing, Expand). The Space the player was in stays put.
  const dropPad = useMemo(
    () => (
      <DropPadOS
        className="!bg-none !bg-[rgba(5,7,20,0.72)]"
        osOn={osOn}
        osApp={osApp}
        onPower={powerOff}
        onOff={powerOff}
        onHome={goHome}
        onNavigate={setOsApp}
        title="DROP PAD OS"
        subtitle="Drop Pad OS"
      />
    ),
    [osOn, osApp, powerOff, goHome]
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      const shell = shellRef.current;
      const active = document.activeElement as HTMLElement | null;
      const action = padKeyAction(event, {
        padOpen: true,
        canOpen: false,
        typing: isTypingTarget(active),
        keyboardFocus: active !== shell && hasKeyboardFocus(active),
        innerDialog: innerDialogOpen(shell),
      });
      if (action !== "close") return;
      event.preventDefault();
      close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  // Leaving the page with the Drop Pad out counts as putting it away.
  useEffect(() => {
    if (!started) return;
    window.addEventListener("pagehide", requestDropDraftSave);
    return () => window.removeEventListener("pagehide", requestDropDraftSave);
  }, [started]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!open || !started || !frame) return;
    const report = () => {
      const box = frame.getBoundingClientRect();
      if (full) onInsets(0, 0);
      else if (window.matchMedia(DOCK_QUERY).matches) onInsets(Math.max(0, window.innerWidth - box.left), 0);
      else onInsets(0, Math.max(0, window.innerHeight - box.top));
    };
    report();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(report);
    observer?.observe(frame);
    window.addEventListener("resize", report);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", report);
    };
  }, [open, started, full, onInsets]);

  return (
    <ActivityProvider>
      <BucketBrainBridge />
      <UnreadReporter onUnread={onUnread} />
      {started && (
        <div className={styles.padLayer} hidden={!open}>
          <div className={styles.padScrim} />
          <div ref={frameRef} className={styles.padFrame} data-full={full} data-still={reducedMotion}>
            <div className={styles.padGlass} aria-hidden />
            <div
              ref={shellRef}
              className={styles.padShell}
              role="dialog"
              aria-modal="true"
              aria-label="Drop Pad OS"
              aria-describedby="anderzone-drop-pad-hint"
              tabIndex={-1}
            >
              <div className={styles.padBar}>
                <div className={styles.padBarRow}>
                  <PixelCanvas
                    render={renderDropPadIcon}
                    deps={[]}
                    scale={2}
                    crop={{ x: 0, y: 0, w: DROP_PAD_ICON_W, h: DROP_PAD_ICON_H }}
                  />
                  <h2 className={`${styles.display} ${styles.padTitle}`}>{source === "station" ? "Drop Pad Station" : "Drop Pad"}</h2>
                  <span className={styles.padSpacer} />
                  <button
                    type="button"
                    className={`${styles.button} ${styles.small} ${styles.ghost}`}
                    aria-pressed={full}
                    title={full ? "Back to the compact Drop Pad" : "Fill the screen with the Drop Pad"}
                    onClick={() => setFull((value) => !value)}
                  >
                    {full ? "Compact" : "Expand"}
                  </button>
                  <button type="button" className={`${styles.button} ${styles.small}`} onClick={close}>
                    {!touch && <span className={styles.keycap}>Tab</span>}
                    Close
                  </button>
                </div>
                <nav className={styles.padBarRow} aria-label="Board pages">
                  <span className={styles.padLinksLabel}>Board</span>
                  {BOARD_LINKS.map((link) => (
                    <a
                      key={link.href}
                      className={styles.padLink}
                      href={link.href}
                      target="_blank"
                      rel="noopener"
                      title={link.hint}
                      aria-label={link.hint}
                    >
                      {link.label}
                    </a>
                  ))}
                </nav>
                <p id="anderzone-drop-pad-hint" className={touch ? styles.padHintQuiet : styles.padHint}>
                  Your Ander waits here and the world stays live. Tab or Escape puts the Drop Pad away. Shift+Tab steps into its controls.
                </p>
              </div>
              <div className={styles.padBody}>
                <BoardClientErrorBoundary
                  name="anderzone-drop-pad"
                  resetLabel="Restart Drop Pad OS"
                  fallback={<PadNotice>Drop Pad OS stopped. Close the Drop Pad and take it out again.</PadNotice>}
                >
                  {dropPad}
                </BoardClientErrorBoundary>
              </div>
            </div>
          </div>
        </div>
      )}
    </ActivityProvider>
  );
}
