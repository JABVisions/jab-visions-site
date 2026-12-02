/**
 * Which key presses take out or put away the Drop Pad.
 *
 * Tab is the Drop Pad key, but it is also how a keyboard moves between
 * controls, and the Drop Pad is full of Board controls and text fields. So
 * Tab only toggles when nobody is using it to navigate or type:
 *
 * - closed: Tab opens it unless a control already has keyboard focus (use
 *   Shift+Tab to reach the HUD buttons from the world);
 * - open: Tab or Escape puts it away, unless the player is typing, is moving
 *   through its controls with the keyboard (Shift+Tab steps into them), or a
 *   dialog inside it is open and should get the key instead.
 */

export type PadKeyEvent = {
  key: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  repeat?: boolean;
};

export type PadKeyState = {
  padOpen: boolean;
  /** The world can take a Drop Pad right now: it has loaded and nothing else is in the way. */
  canOpen: boolean;
  /** Focus is in a text field, select or editable area. */
  typing: boolean;
  /** A control (other than the Drop Pad's own frame) holds focus that came from the keyboard. */
  keyboardFocus: boolean;
  /** Something inside the Drop Pad has opened its own dialog (Drop Studio, a viewer, a form). */
  innerDialog: boolean;
};

export type PadKeyAction = "open" | "close" | null;

export function padKeyAction(event: PadKeyEvent, state: PadKeyState): PadKeyAction {
  if (event.ctrlKey || event.altKey || event.metaKey || event.repeat) return null;

  if (event.key === "Tab") {
    if (event.shiftKey || state.typing || state.keyboardFocus) return null;
    if (!state.padOpen) return state.canOpen ? "open" : null;
    return state.innerDialog ? null : "close";
  }

  if (event.key === "Escape" && state.padOpen && !event.shiftKey) {
    return state.innerDialog ? null : "close";
  }

  return null;
}

type FocusTarget = {
  tagName?: string;
  isContentEditable?: boolean;
  type?: string;
};

const NON_TEXT_INPUTS = new Set(["button", "checkbox", "radio", "range", "color", "file", "submit", "reset", "image"]);

/** True when key presses on this element are text entry rather than shortcuts. */
export function isTypingTarget(target: FocusTarget | null | undefined): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = (target.tagName ?? "").toUpperCase();
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") return !NON_TEXT_INPUTS.has((target.type ?? "text").toLowerCase());
  return false;
}

type FocusEvents = Pick<EventTarget, "addEventListener" | "removeEventListener">;

let lastInput: "keyboard" | "pointer" = "pointer";
let focusedBy: "keyboard" | "pointer" = "pointer";

/**
 * Remember how the focused element got its focus. The browser's own
 * :focus-visible cannot answer this from inside a key handler: pressing any
 * key switches it on for whatever is focused, including a button that was
 * clicked. Returns a function that stops watching.
 */
export function watchFocusSource(target: FocusEvents): () => void {
  const onKey = () => {
    lastInput = "keyboard";
  };
  const onPointer = () => {
    lastInput = "pointer";
  };
  const onFocus = () => {
    focusedBy = lastInput;
  };
  // Capture, so a handler that stops an event further down cannot hide it from here.
  const capture = { capture: true };
  const listeners: Array<[string, () => void]> = [
    ["keydown", onKey],
    ["pointerdown", onPointer],
    ["mousedown", onPointer],
    ["touchstart", onPointer],
    ["focusin", onFocus],
  ];
  for (const [type, listener] of listeners) target.addEventListener(type, listener, capture);
  return () => {
    for (const [type, listener] of listeners) target.removeEventListener(type, listener, capture);
  };
}

/** True when this element is a control that was reached with the keyboard rather than clicked or tapped. */
export function hasKeyboardFocus(target: FocusTarget | null | undefined): boolean {
  if (!target) return false;
  const tag = (target.tagName ?? "").toUpperCase();
  if (!tag || tag === "BODY" || tag === "HTML" || tag === "CANVAS") return false;
  return focusedBy === "keyboard";
}
