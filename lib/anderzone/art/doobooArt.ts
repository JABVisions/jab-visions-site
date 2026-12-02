import { DOOBOO_EARS, DOOBOO_PATTERNS, DOOBOO_VARIETIES, varietyOf, type DoobooTraits } from "../dooboo";
import { PAL } from "./palette";
import { PixelBuf, darken, hash2, lighten, type Color } from "./pixel";

/**
 * Dooboo sprites: a round ball of fur with oversized ears, big eyes, one tiny
 * fang and stubby paws. Drawn facing screen-left; the game mirrors them.
 */
export const DOOBOO_FRAME_W = 22;
export const DOOBOO_FRAME_H = 22;
export const DOOBOO_ANCHOR = { x: 11, y: 20 };

export const DOOBOO_FRAMES = {
  frontIdle: [0, 1],
  frontHop: [2, 3],
  sleep: [4],
  happy: [5],
  backIdle: [6, 7],
  backHop: [8, 9],
} as const;
export const DOOBOO_FRAME_COUNT = 10;

type View = "front" | "back";
type Pose = { dy: number; squash: number; tuck: boolean; face: "open" | "closed" | "happy"; curled: boolean };

const P = (dy: number, squash = 0, tuck = false, face: Pose["face"] = "open", curled = false): Pose => ({ dy, squash, tuck, face, curled });

const FRONT: Pose[] = [P(0), P(0, 1), P(-1), P(-3, 0, true), P(0, 0, false, "closed", true), P(-1, 0, false, "happy")];
const BACK: Pose[] = [P(0), P(0, 1), P(-1), P(-3, 0, true)];

function drawEars(buf: PixelBuf, ears: string, fur: Color, dark: Color, inner: Color, view: View, dy: number, droop: boolean) {
  const y = 8 + dy;
  if (ears === "floppy" || droop) {
    // Ears that start at the top of the head and hang down past the cheeks.
    const offsets = [3, 2, 1, 1, 1, 1, 2];
    offsets.forEach((offset, r) => {
      const width = r === offsets.length - 1 ? 2 : 3;
      buf.rect(1 + offset, y - 1 + r, width, 1, r >= 5 ? dark : fur);
      buf.rect(21 - offset - width, y - 1 + r, width, 1, r >= 5 || view === "back" ? dark : fur);
      if (view === "front" && r >= 2 && r <= 4) {
        buf.set(2 + offset, y - 1 + r, inner);
        buf.set(19 - offset, y - 1 + r, inner);
      }
    });
    return;
  }
  if (ears === "round") {
    for (const cx of [5, 17]) {
      buf.ellipse(cx, y - 2, 3.3, 3.3, fur);
      if (view === "front") buf.ellipse(cx, y - 2, 1.6, 1.6, inner);
      else buf.set(cx + 1, y - 1, dark);
    }
    return;
  }
  if (ears === "tuft") {
    for (const [x, lean] of [
      [6, -1],
      [15, 1],
    ] as const) {
      buf.rect(x, y - 4, 2, 5, fur);
      buf.rect(x + lean, y - 7, 2, 4, fur);
      buf.rect(x + lean - 1, y - 9, 4, 3, view === "front" ? inner : lighten(fur, 0.3));
      buf.set(x + lean + 1, y - 7, dark);
    }
    return;
  }
  // Bat ears: big triangles pointing up and out.
  for (const [base, dir] of [
    [7, -1],
    [14, 1],
  ] as const) {
    for (let r = 0; r < 7; r++) {
      const width = Math.max(1, 5 - Math.floor(r * 0.7));
      const x = dir === -1 ? base - width + 1 - Math.floor(r / 2) : base + Math.floor(r / 2);
      buf.rect(x, y - r, width, 1, fur);
      if (view === "front" && r > 0 && r < 5 && width > 2) buf.rect(x + 1, y - r, width - 2, 1, inner);
      if (dir === 1) buf.set(x + width - 1, y - r, dark);
    }
  }
}

function drawFrame(traits: DoobooTraits, view: View, pose: Pose): PixelBuf {
  const buf = new PixelBuf(DOOBOO_FRAME_W, DOOBOO_FRAME_H);
  const variety = varietyOf(traits);
  const fur = variety.color;
  const dark = darken(fur, 0.24);
  const light = lighten(fur, 0.3);
  const pale = lighten(fur, 0.62);
  const inner = variety.accent;
  const paw = traits.pattern === "socks" ? PAL.white : dark;

  const cx = 11;
  const cy = (pose.curled ? 15 : 13.5) + pose.dy + pose.squash * 0.5;
  const rx = pose.curled ? 8 : 6.6 + pose.squash * 0.5;
  const ry = pose.curled ? 4.2 : 5.6 - pose.squash * 0.5;

  if (!pose.curled) drawEars(buf, traits.ears, fur, dark, inner, view, pose.dy + pose.squash, false);

  // Tail puff, visible from behind and poking out on the far side from the front.
  if (view === "back") {
    buf.ellipse(16.5, cy + 2, 2.6, 2.4, light);
    buf.set(17, cy + 3, fur);
  } else if (!pose.curled) {
    buf.ellipse(17.5, cy + 2.5, 1.8, 1.8, light);
  }

  // Paws sit on the ground unless the Dooboo is mid-hop.
  if (!pose.curled) {
    const footY = 18 + (pose.tuck ? pose.dy + 1 : Math.min(0, pose.dy + 1));
    buf.rect(6, footY, 3, 2, paw);
    buf.rect(13, footY, 3, 2, paw);
  }

  // Body with a shaded far side and a few fur tufts breaking the outline.
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const nx = (x + 0.5 - cx) / rx;
      const ny = (y + 0.5 - cy) / ry;
      const dist = nx * nx + ny * ny;
      if (dist > 1) continue;
      let color = fur;
      if (nx > 0.55 || ny > 0.7) color = dark;
      else if (nx < -0.2 && ny < -0.45) color = light;
      if (dist < 0.8 && hash2(x, y - Math.round(pose.dy), 5) < 0.07) color = lighten(color, 0.16);
      buf.set(x, y, color);
    }
  }
  const tuftY = Math.round(cy - ry);
  buf.set(10, tuftY - 1, fur);
  buf.set(12, tuftY - 1, fur);
  buf.set(11, tuftY - 2, light);
  buf.set(Math.round(cx - rx) - 1, Math.round(cy) + 1, fur);
  buf.set(Math.round(cx + rx), Math.round(cy) + 2, dark);

  const top = Math.round(cy - ry);
  if (traits.pattern === "spots") {
    const spots = view === "front" ? [[13, 3], [15, 6], [5, 2]] : [[7, 3], [12, 2], [9, 6], [14, 6]];
    for (const [x, dyy] of spots) buf.rect(x, top + dyy, 2, 2, dark);
  }
  if (traits.pattern === "stripes") {
    const stripes = view === "front" ? [[9, 0, 4], [8, 2, 2], [12, 2, 2]] : [[8, 1, 6], [7, 4, 8], [8, 7, 6]];
    for (const [x, dyy, w] of stripes) buf.rect(x, top + dyy, w, 1, dark);
  }

  if (pose.curled) {
    // Asleep: ears folded flat along the body, eyes shut.
    buf.rect(3, Math.round(cy) - 3, 4, 2, dark);
    buf.rect(4, Math.round(cy) - 2, 2, 1, inner);
    buf.rect(15, Math.round(cy) - 4, 4, 2, dark);
    if (view === "front") {
      buf.rect(6, Math.round(cy), 3, 1, PAL.ink);
      buf.rect(11, Math.round(cy), 3, 1, PAL.ink);
      buf.set(9, Math.round(cy) + 1, 0xb0306a);
    }
    buf.outline(PAL.ink);
    return buf;
  }

  if (view === "front") {
    const eyeY = Math.round(cy) - 3;
    if (traits.pattern === "mask") buf.rect(4, eyeY - 1, 11, 5, dark);
    if (traits.pattern === "belly" || traits.pattern === "socks") buf.ellipse(9.5, cy + 3, 3.6, 2.4, pale);
    for (const x of [5, 10]) {
      if (pose.face === "happy") {
        buf.set(x, eyeY + 2, PAL.ink);
        buf.set(x + 1, eyeY + 1, PAL.ink);
        buf.set(x + 2, eyeY + 2, PAL.ink);
      } else if (pose.face === "closed") {
        buf.rect(x, eyeY + 1, 3, 1, PAL.ink);
      } else {
        buf.rect(x, eyeY, 3, 3, PAL.white);
        buf.rect(x, eyeY + 1, 2, 2, PAL.ink);
        buf.set(x, eyeY + 1, PAL.white);
      }
    }
    buf.set(8, eyeY + 4, 0xb0306a);
    buf.rect(7, eyeY + 5, 3, 1, darken(fur, 0.45));
    buf.set(7, eyeY + 6, PAL.white);
  }

  buf.outline(PAL.ink);
  return buf;
}

export function renderDoobooSheet(traits: DoobooTraits): PixelBuf {
  const sheet = new PixelBuf(DOOBOO_FRAME_W * DOOBOO_FRAME_COUNT, DOOBOO_FRAME_H);
  const frames: [View, Pose][] = [
    ...FRONT.map((pose): [View, Pose] => ["front", pose]),
    ...BACK.map((pose): [View, Pose] => ["back", pose]),
  ];
  frames.forEach(([view, pose], index) => sheet.blit(drawFrame(traits, view, pose), index * DOOBOO_FRAME_W, 0));
  return sheet;
}

export function renderDoobooPortrait(traits: DoobooTraits): PixelBuf {
  return drawFrame(traits, "front", FRONT[0]);
}

/** Contact sheet used by scripts/anderzone-art-preview.cjs. */
export function previewDoobooSheet(): PixelBuf {
  const out = new PixelBuf(DOOBOO_FRAME_W * DOOBOO_FRAME_COUNT, DOOBOO_FRAME_H * DOOBOO_VARIETIES.length);
  DOOBOO_VARIETIES.forEach((variety, row) => {
    const traits = {
      variety: variety.id,
      ears: DOOBOO_EARS[row % DOOBOO_EARS.length].id,
      pattern: DOOBOO_PATTERNS[row % DOOBOO_PATTERNS.length].id,
    };
    out.blit(renderDoobooSheet(traits), 0, row * DOOBOO_FRAME_H);
  });
  return out;
}
