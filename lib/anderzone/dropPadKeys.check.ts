import { hasKeyboardFocus, isTypingTarget, padKeyAction, watchFocusSource, type PadKeyState } from "./dropPadKeys";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const world: PadKeyState = { padOpen: false, canOpen: true, typing: false, keyboardFocus: false, innerDialog: false };
const pad: PadKeyState = { ...world, padOpen: true };
const tab = { key: "Tab" };
const escape = { key: "Escape" };

// In the world.
assert(padKeyAction(tab, world) === "open", "Tab takes out the Drop Pad");
assert(padKeyAction(tab, { ...world, canOpen: false }) === null, "Tab waits while a dialog, Build Mode or loading is in the way");
assert(padKeyAction(tab, { ...world, typing: true }) === null, "Tab in a text field stays with the text field");
assert(padKeyAction(tab, { ...world, keyboardFocus: true }) === null, "Tab keeps moving focus for someone using the keyboard on the HUD");
assert(padKeyAction({ key: "Tab", shiftKey: true }, world) === null, "Shift+Tab is always focus navigation");
assert(padKeyAction(escape, world) === null, "Escape does nothing when the Drop Pad is away");
for (const key of ["e", "E", " ", "Enter", "w", "ArrowUp", "t"]) {
  assert(padKeyAction({ key }, world) === null && padKeyAction({ key }, pad) === null, `"${key}" is not a Drop Pad key`);
}

// With the Drop Pad open.
assert(padKeyAction(tab, pad) === "close" && padKeyAction(escape, pad) === "close", "Tab or Escape puts the Drop Pad away");
assert(padKeyAction(tab, { ...pad, canOpen: false }) === "close", "putting it away never depends on what the world allows");
assert(padKeyAction(tab, { ...pad, typing: true }) === null, "Tab while typing in the Drop Pad does not close it");
assert(padKeyAction(escape, { ...pad, typing: true }) === "close", "Escape still closes from a text field");
assert(padKeyAction(tab, { ...pad, keyboardFocus: true }) === null, "Tab moves between Drop Pad controls for keyboard users");
assert(padKeyAction({ key: "Tab", shiftKey: true }, pad) === null, "Shift+Tab steps into the Drop Pad's controls");
assert(
  padKeyAction(tab, { ...pad, innerDialog: true }) === null && padKeyAction(escape, { ...pad, innerDialog: true }) === null,
  "keys go to a dialog opened inside the Drop Pad, such as Drop Studio"
);

// Modifiers and held keys never toggle.
for (const modifier of ["ctrlKey", "altKey", "metaKey", "repeat"] as const) {
  assert(padKeyAction({ key: "Tab", [modifier]: true }, world) === null, `Tab with ${modifier} does not open`);
  assert(padKeyAction({ key: "Tab", [modifier]: true }, pad) === null, `Tab with ${modifier} does not close`);
  assert(padKeyAction({ key: "Escape", [modifier]: true }, pad) === null, `Escape with ${modifier} does not close`);
}

// What counts as typing.
assert(isTypingTarget({ tagName: "TEXTAREA" }) && isTypingTarget({ tagName: "select" }), "text areas and selects are typing targets");
assert(isTypingTarget({ tagName: "INPUT" }) && isTypingTarget({ tagName: "INPUT", type: "search" }), "text inputs are typing targets");
assert(isTypingTarget({ tagName: "DIV", isContentEditable: true }), "editable areas are typing targets");
for (const type of ["button", "checkbox", "radio", "range", "file", "submit"]) {
  assert(!isTypingTarget({ tagName: "INPUT", type }), `an input of type ${type} is not text entry`);
}
assert(!isTypingTarget({ tagName: "BUTTON" }) && !isTypingTarget({ tagName: "BODY" }) && !isTypingTarget(null), "buttons and the page are not typing targets");

// What counts as keyboard focus: how the control was reached, not what is pressed now.
const page = new EventTarget();
const stop = watchFocusSource(page);
const button = { tagName: "BUTTON" };
assert(!hasKeyboardFocus(button), "nothing counts as keyboard focus before any input");
page.dispatchEvent(new Event("pointerdown"));
page.dispatchEvent(new Event("focusin"));
assert(!hasKeyboardFocus(button), "a button that was clicked does not have keyboard focus");
page.dispatchEvent(new Event("keydown"));
assert(!hasKeyboardFocus(button), "pressing a key does not turn a clicked button into keyboard focus");
page.dispatchEvent(new Event("focusin"));
assert(hasKeyboardFocus(button), "a button reached with the keyboard has keyboard focus");
assert(!hasKeyboardFocus({ tagName: "BODY" }) && !hasKeyboardFocus({ tagName: "CANVAS" }) && !hasKeyboardFocus(null), "the page and the game canvas never count");
page.dispatchEvent(new Event("touchstart"));
page.dispatchEvent(new Event("focusin"));
assert(!hasKeyboardFocus(button), "a tap takes keyboard focus away again");
stop();
page.dispatchEvent(new Event("keydown"));
page.dispatchEvent(new Event("focusin"));
assert(!hasKeyboardFocus(button), "nothing is tracked after watching stops");

console.log("anderzone drop pad key checks passed");
