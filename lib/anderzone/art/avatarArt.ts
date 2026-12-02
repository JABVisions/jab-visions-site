import {
  CLOTH_COLORS,
  DEFAULT_APPEARANCE,
  HAIR_COLORS,
  HAIR_STYLES,
  HAT_STYLES,
  SKIN_TONES,
  TOP_STYLES,
  swatchColor,
  type Appearance,
} from "../avatar";
import { PAL, SIGNAL_COLORS } from "./palette";
import { PixelBuf, darken, hash2, lighten, mix, type Color } from "./pixel";

/**
 * Ander sprites. Every part is drawn on one 24x36 frame with the feet centred
 * at (12, 34), so body, clothes, hair, hats and accessories layer without any
 * per-item offsets. Two views are drawn (front and back three-quarter, facing
 * screen-left); the game mirrors them for the other two facings.
 */
export const AVATAR_FRAME_W = 24;
export const AVATAR_FRAME_H = 36;
/** Feet position inside a frame. */
export const AVATAR_ANCHOR = { x: 12, y: 34 };

export const AVATAR_FRAMES = {
  frontIdle: [0, 1],
  frontWalk: [2, 3, 4, 5],
  frontWave: [6, 7],
  backIdle: [8, 9],
  backWalk: [10, 11, 12, 13],
} as const;
export const AVATAR_FRAME_COUNT = 14;

type View = "front" | "back";
type Pose = {
  /** Upper body offset in pixels (positive is down). */
  bob: number;
  liftLeft: boolean;
  liftRight: boolean;
  nearArm: number;
  farArm: number;
  wave: 0 | 1 | 2;
};

const REST: Pose = { bob: 0, liftLeft: false, liftRight: false, nearArm: 0, farArm: 0, wave: 0 };
const IDLE: Pose[] = [REST, { ...REST, bob: 1 }];
const WALK: Pose[] = [
  { ...REST, liftLeft: true, nearArm: -1, farArm: 1 },
  { ...REST, bob: -1 },
  { ...REST, liftRight: true, nearArm: 1, farArm: -1 },
  { ...REST, bob: -1 },
];
const WAVE: Pose[] = [
  { ...REST, wave: 1 },
  { ...REST, wave: 2 },
];

const HEAD_X = 5;
const HEAD_Y = 9;
const HAIR_X = 4;
const HAIR_Y = 6;

type Mask = { rows: readonly string[]; x?: number; y?: number };

// Hair masks sit on a 16-wide grid whose top-left is (HAIR_X, HAIR_Y); the
// head starts three rows down. h = base, d = shaded side, l = highlight.
const HAIR_FRONT: Record<string, Mask> = {
  short: {
    rows: [
      "",
      "",
      "...hhhhhhhhhh...",
      "..hhlhhhhhhhhh..",
      ".hhlhhhhhhhhhhd.",
      "hhhhhhhhhhhhhhdd",
      "hhhhhhhhhhhhhddd",
      "hhh.hhh.hhhhhddd",
      "hh...........ddd",
      "h.............dd",
    ],
  },
  spiky: {
    rows: [
      "..h..h...h..h...",
      ".hhh.hh.hhh.hh..",
      ".hhhhhhhhhhhhhh.",
      ".hhlhhlhhhlhhhh.",
      ".hhhhhhhhhhhhhd.",
      "hhhhhhhhhhhhhhdd",
      "hhhhhhhhhhhhhddd",
      "hh.hh.hh.hh.hddd",
      "h............ddd",
      "..............dd",
    ],
  },
  bob: {
    rows: [
      "",
      "",
      "...hhhhhhhhhh...",
      "..hhlhhhhhhhhh..",
      ".hhlhhhhhhhhhhd.",
      "hhhhhhhhhhhhhhdd",
      "hhhhhhhhhhhhhddd",
      "hhhhhhhhhhhhhddd",
      "hh...........ddd",
      "hh...........ddd",
      "hh...........ddd",
      "hh...........ddd",
      "hh...........ddd",
      "hhh.........dddd",
      ".hh.........ddd.",
    ],
  },
  long: {
    rows: [
      "",
      "",
      "...hhhhhhhhhh...",
      "..hhlhhhhhhhhh..",
      ".hhlhhhhhhhhhhd.",
      "hhhhhhhhhhhhhhdd",
      "hhhhhhhhhhhhhddd",
      "hhhh.hhhhhhhhddd",
      "hh...........ddd",
      "hh...........ddd",
      "hh...........ddd",
      "hh...........ddd",
      "hh...........ddd",
      "hh...........ddd",
    ],
  },
  puffs: {
    rows: [
      ".hh..........hh.",
      "hhlh........hhdd",
      "hhhhhhhhhhhhhddd",
      ".hhhlhhhhhhhhhd.",
      ".hhlhhhhhhhhhhd.",
      "hhhhhhhhhhhhhhdd",
      "hhhhhhhhhhhhhddd",
      "hhh.hhh.hhhhhddd",
      "hh...........ddd",
    ],
  },
  curly: {
    rows: [
      "....hhhhhhhh....",
      "..hhhhhhhhhhhh..",
      ".hhhhhhhhhhhhhh.",
      "hhhhhhhhhhhhhhhd",
      "hhhhhhhhhhhhhhdd",
      "hhhhhhhhhhhhhhdd",
      "hhhhhhhhhhhhhddd",
      "hhhh.hh.hhhhhddd",
      "hhh..........ddd",
      "hhh..........ddd",
      ".hh..........dd.",
    ],
  },
  mohawk: {
    rows: [
      "......hhhh......",
      "......hlhd......",
      "......hhhd......",
      "......hhhd......",
      "......hhhd......",
      "......hhhd......",
      "......hhd.......",
    ],
    y: HAIR_Y - 2,
  },
  ponytail: {
    rows: [
      "",
      "",
      "...hhhhhhhhhh...",
      "..hhlhhhhhhhhh..",
      ".hhlhhhhhhhhhhd.",
      "hhhhhhhhhhhhhhdd",
      "hhhhhhhhhhhhhddd",
      "hhh.hhhhh.hhhddd",
      "hh...........ddd",
      "h.............dd",
    ],
  },
};

/** Hair that hangs behind the body in the front view. */
const HAIR_FRONT_BEHIND: Record<string, Mask> = {
  long: {
    rows: ["hhhhhhhhhhhhhddd", "hhhhhhhhhhhhhddd", "hhhhhhhhhhhhhddd", "hhhhhhhhhhhhhddd", "hhhhhhhhhhhhhddd", "hhhhhhhhhhhhhddd", ".hhhhhhhhhhhhdd."],
    y: HAIR_Y + 14,
  },
  ponytail: {
    rows: ["hd.", "hhd", "hhd", "hhd", "hhd", "hhd", "hhd", ".hd", ".hd", ".d."],
    x: HAIR_X + 15,
    y: HAIR_Y + 5,
  },
};

function backCap(lastRow: number, wide = false): string[] {
  const rows = ["", "", "...hhhhhhhhhh...", "..hhlhhhhhhhhh..", ".hhlhhhhhhhhhhd."];
  for (let r = 5; r <= lastRow; r++) rows.push("hhhhhhhhhhhhhhdd");
  rows.push(wide ? "hhhhhhhhhhhhhddd" : ".hhhhhhhhhhhhdd.");
  rows.push(wide ? ".hhhhhhhhhhhhdd." : "..hhhhhhhhhddd..");
  return rows;
}

const HAIR_BACK: Record<string, Mask> = {
  short: { rows: backCap(10) },
  spiky: {
    rows: ["..h..h...h..h...", ".hhh.hh.hhh.hh..", ".hhhhhhhhhhhhhh.", ".hhlhhlhhhlhhhh.", ".hhhhhhhhhhhhhd.", ...backCap(10).slice(5)],
  },
  bob: { rows: backCap(12, true) },
  long: { rows: backCap(19, true) },
  puffs: { rows: [".hh..........hh.", "hhlh........hhdd", "hhhhhhhhhhhhhddd", ".hhhlhhhhhhhhhd.", ".hhlhhhhhhhhhhd.", ...backCap(10).slice(5)] },
  curly: {
    rows: ["....hhhhhhhh....", "..hhhhhhhhhhhh..", ".hhhhhhhhhhhhhh.", "hhhhhhhhhhhhhhhd", ...backCap(11, true).slice(4)],
  },
  mohawk: {
    rows: ["......hhhh......", "......hlhd......", "......hhhd......", "......hhhd......", "......hhhd......", "......hhhd......", "......hhhd......", "......hhhd......", "......hhhd......", "......hhhd......", "......hhd......."],
    y: HAIR_Y - 2,
  },
  ponytail: {
    rows: [...backCap(10), "......hhd.......", "......hhhd......", "......hhhd......", "......hhhd......", "......hhd.......", ".......hd......."],
  },
};

const HAT_FRONT: Record<string, Mask> = {
  cap: {
    rows: ["", "......cccccccc......", "....cclccccccccc....", "...cclccccccccccc...", "...ccccccccccccck...", "..cccccccccccccckk..", "kkkkkkkkkkkkk......."],
    x: 2,
  },
  beanie: {
    rows: ["......wwww......", "......wwww......", "....cccccccc....", "..cclccccccccc..", ".cclccccccccccc.", ".ccccccccccccck.", "cccccccccccccckk", "llllllllllllllkk", "llllllllllllllkk"],
    y: HAIR_Y - 2,
  },
  headphones: {
    rows: ["", "....kkkkkkkk....", "..kkkkkkkkkkkk..", ".kk..........kk.", "kk............kk", "kk............kk", "cc............cc", "cl............cc", "cc............cc", "cc............cc", "cc............cc"],
  },
};

const HAT_BACK: Record<string, Mask> = {
  cap: {
    rows: ["", "......cccccccc......", "....cclccccccccc....", "...cclccccccccccc...", "...ccccccccccccck...", "..cccccccccccccckk..", "..kccccccccccccckk.."],
    x: 2,
  },
  beanie: HAT_FRONT.beanie,
  headphones: HAT_FRONT.headphones,
};

function stampMask(buf: PixelBuf, mask: Mask | undefined, palette: Record<string, Color>, dy: number, defaultX = HAIR_X, defaultY = HAIR_Y) {
  if (!mask) return;
  buf.sprite(mask.rows, palette, mask.x ?? defaultX, (mask.y ?? defaultY) + dy);
}

function tones(color: Color) {
  return { base: color, dark: darken(color, 0.24), light: lighten(color, 0.22) };
}

function drawHead(buf: PixelBuf, skin: Color, dy: number) {
  const shade = darken(skin, 0.16);
  for (let r = 0; r < 12; r++) {
    const inset = r === 0 || r === 11 ? 2 : r === 1 || r === 10 ? 1 : 0;
    for (let c = inset; c < 14 - inset; c++) {
      const shaded = c === 13 - inset || r === 11 || (r === 10 && c >= 10);
      buf.set(HEAD_X + c, HEAD_Y + r + dy, shaded ? shade : skin);
    }
  }
}

function drawFace(buf: PixelBuf, eyes: string, skin: Color, dy: number) {
  const y = HEAD_Y + 5 + dy;
  const far = HEAD_X + 2;
  const near = HEAD_X + 8;
  const ink = PAL.ink;
  for (const x of [far, near]) {
    if (eyes === "wide") {
      buf.rect(x - 1, y, 3, 3, PAL.white);
      buf.rect(x - 1, y + 1, 2, 2, ink);
    } else if (eyes === "sparkle") {
      buf.rect(x, y, 2, 3, 0x6a4ad8);
      buf.set(x, y, PAL.white);
      buf.set(x + 1, y + 2, ink);
      buf.set(x, y + 2, ink);
    } else if (eyes === "sleepy") {
      buf.rect(x - 1, y + 1, 3, 1, ink);
      buf.set(x + 1, y + 2, ink);
    } else if (eyes === "happy") {
      buf.set(x - 1, y + 2, ink);
      buf.set(x, y + 1, ink);
      buf.set(x + 1, y + 2, ink);
    } else {
      buf.rect(x, y, 2, 3, ink);
      buf.set(x, y, PAL.white);
    }
  }
  const blush = mix(skin, 0xff5a8a, 0.42);
  buf.set(HEAD_X + 1, HEAD_Y + 8 + dy, blush);
  buf.rect(HEAD_X + 10, HEAD_Y + 8 + dy, 2, 1, blush);
  buf.rect(HEAD_X + 5, HEAD_Y + 9 + dy, 2, 1, mix(skin, 0x6a1f3a, 0.62));
}

function drawLegs(buf: PixelBuf, a: Appearance, skin: Color, view: View, pose: Pose) {
  const dress = a.top === "dress";
  const pants = tones(swatchColor(CLOTH_COLORS, a.bottomColor));
  const top = tones(swatchColor(CLOTH_COLORS, a.topColor));
  const shoe = tones(swatchColor(CLOTH_COLORS, a.shoeColor));
  const skinShade = darken(skin, 0.16);
  const bare = dress || a.bottom === "skirt";
  const toe = view === "front" ? -1 : 0;

  const leg = (x: number, lifted: boolean, shaded: boolean) => {
    const rows = lifted ? 2 : 3;
    for (let r = 0; r < rows; r++) {
      const clothed = !bare && (a.bottom === "pants" || r === 0);
      const color = clothed ? (shaded ? pants.dark : pants.base) : shaded ? skinShade : skin;
      buf.rect(x, 29 + r, 3, 1, color);
    }
    const shoeY = 29 + rows;
    buf.rect(x + toe - (lifted ? 1 : 0), shoeY, 4, 2, shoe.base);
    buf.rect(x + toe - (lifted ? 1 : 0), shoeY + 1, 4, 1, shoe.dark);
  };
  leg(13, pose.liftRight, true);
  leg(8, pose.liftLeft, false);

  if (dress) {
    buf.rect(7, 28, 10, 3, top.base);
    buf.rect(15, 28, 2, 3, top.dark);
    buf.rect(7, 30, 10, 1, top.dark);
  } else if (a.bottom === "skirt") {
    buf.rect(7, 28, 10, 2, pants.base);
    buf.rect(15, 28, 2, 2, pants.dark);
    buf.rect(7, 29, 10, 1, pants.dark);
  } else {
    buf.rect(8, 28, 8, 1, pants.base);
    buf.rect(14, 28, 2, 1, pants.dark);
  }
}

function drawArm(buf: PixelBuf, a: Appearance, skin: Color, x: number, dy: number, shaded: boolean) {
  const top = tones(a.top === "suit" ? 0xe4e8ff : swatchColor(CLOTH_COLORS, a.topColor));
  const sleeveRows = a.top === "tee" || a.top === "stripes" || a.top === "dress" ? 3 : 5;
  for (let r = 0; r < 6; r++) {
    const sleeve = r < sleeveRows;
    let color = sleeve ? (shaded ? top.dark : top.base) : shaded ? darken(skin, 0.16) : skin;
    if (a.top === "suit" && r === 4) color = swatchColor(CLOTH_COLORS, a.topColor);
    buf.rect(x, 21 + r + dy, 2, 1, color);
  }
}

function drawWaveArm(buf: PixelBuf, a: Appearance, skin: Color, dy: number, step: 1 | 2) {
  const top = tones(a.top === "suit" ? 0xe4e8ff : swatchColor(CLOTH_COLORS, a.topColor));
  buf.rect(6, 21 + dy, 2, 2, top.base);
  buf.rect(5, 19 + dy, 2, 2, top.base);
  if (step === 1) {
    buf.rect(4, 16 + dy, 2, 3, skin);
    buf.rect(3, 15 + dy, 2, 2, skin);
  } else {
    buf.rect(4, 15 + dy, 2, 4, skin);
    buf.rect(4, 14 + dy, 3, 2, skin);
  }
}

function drawTorso(buf: PixelBuf, a: Appearance, skin: Color, view: View, dy: number) {
  const colour = swatchColor(CLOTH_COLORS, a.topColor);
  const top = tones(a.top === "suit" ? 0xe4e8ff : colour);
  const y = 21 + dy;
  buf.rect(8, y, 8, 7, top.base);
  buf.rect(14, y, 2, 7, top.dark);
  buf.rect(8, y + 6, 8, 1, top.dark);

  if (a.top === "stripes") {
    for (const r of [1, 3, 5]) {
      buf.rect(8, y + r, 6, 1, PAL.white);
      buf.rect(14, y + r, 2, 1, 0xc8c8e0);
    }
  }
  if (view === "front") {
    if (a.top === "tee" || a.top === "stripes" || a.top === "dress") buf.rect(10, y, 3, 1, darken(skin, 0.16));
    if (a.top === "hoodie") {
      buf.rect(8, y, 8, 1, top.dark);
      buf.set(10, y + 1, PAL.white);
      buf.set(10, y + 2, PAL.white);
      buf.set(13, y + 1, PAL.white);
      buf.set(13, y + 2, PAL.white);
      buf.rect(9, y + 4, 5, 1, top.dark);
    }
    if (a.top === "jacket") {
      buf.rect(10, y, 3, 7, PAL.white);
      buf.rect(10, y + 6, 3, 1, 0xc8c8e0);
      buf.set(9, y, top.light);
      buf.set(13, y, top.light);
    }
    if (a.top === "suit") {
      buf.rect(9, y + 2, 2, 2, swatchColor(SIGNAL_COLORS, a.signal));
      buf.rect(8, y + 6, 8, 1, colour);
      buf.rect(8, y, 8, 1, colour);
    }
  } else {
    if (a.top === "hoodie") {
      buf.rect(8, y - 1, 8, 3, top.dark);
      buf.rect(9, y + 2, 6, 1, top.dark);
    }
    if (a.top === "jacket") buf.rect(8, y, 8, 1, top.light);
    if (a.top === "suit") {
      buf.rect(8, y + 6, 8, 1, colour);
      buf.rect(8, y, 8, 1, colour);
      buf.rect(10, y + 2, 4, 3, 0xb8c0e8);
    }
  }
}

function drawAccessory(buf: PixelBuf, a: Appearance, view: View, dy: number, layer: "body" | "face") {
  const colour = tones(swatchColor(CLOTH_COLORS, a.accessoryColor));
  if (a.accessory === "backpack" && layer === "body") {
    if (view === "back") {
      buf.rect(9, 21 + dy, 7, 7, colour.base);
      buf.rect(14, 21 + dy, 2, 7, colour.dark);
      buf.rect(10, 24 + dy, 4, 3, colour.light);
      buf.rect(10, 26 + dy, 4, 1, colour.dark);
    } else {
      buf.rect(9, 21 + dy, 1, 5, colour.dark);
      buf.rect(14, 21 + dy, 1, 5, colour.dark);
      buf.rect(16, 22 + dy, 2, 5, colour.base);
    }
  }
  if (a.accessory === "scarf" && layer === "face") {
    buf.rect(7, 20 + dy, 10, 2, colour.base);
    buf.rect(15, 20 + dy, 2, 2, colour.dark);
    buf.rect(9, 20 + dy, 1, 2, colour.light);
    buf.rect(12, 20 + dy, 1, 2, colour.light);
    if (view === "front") {
      buf.rect(8, 22 + dy, 2, 4, colour.base);
      buf.rect(8, 25 + dy, 2, 1, colour.light);
    } else {
      buf.rect(13, 22 + dy, 2, 4, colour.dark);
    }
  }
  if (a.accessory === "glasses" && layer === "face" && view === "front") {
    const y = HEAD_Y + 4 + dy;
    const frame = colour.dark;
    for (const x of [HEAD_X + 1, HEAD_X + 7]) {
      buf.rect(x, y, 4, 1, frame);
      buf.rect(x, y + 4, 4, 1, frame);
      buf.rect(x, y, 1, 5, frame);
      buf.rect(x + 3, y, 1, 5, frame);
    }
    buf.rect(HEAD_X + 5, y + 1, 2, 1, frame);
    buf.rect(HEAD_X + 11, y + 1, 3, 1, frame);
  }
}

function drawHelmet(buf: PixelBuf, colour: Color, view: View, dy: number) {
  const cx = 12;
  const cy = HEAD_Y + 5.5 + dy;
  for (let y = Math.floor(cy - 10); y <= Math.ceil(cy + 9); y++) {
    for (let x = 1; x < 23; x++) {
      const nx = (x + 0.5 - cx) / 9.6;
      const ny = (y + 0.5 - cy) / 8.6;
      const dist = nx * nx + ny * ny;
      if (dist > 1) continue;
      if (dist > 0.8) buf.set(x, y, PAL.white);
      else if (view === "back") buf.set(x, y, nx > 0.35 ? 0xb8c0e8 : 0xe4e8ff);
      else if (nx < -0.25 && ny < -0.2 && dist > 0.42 && dist < 0.62) buf.set(x, y, PAL.white, 220);
      else buf.set(x, y, PAL.cyan, 26);
    }
  }
  buf.rect(8, HEAD_Y + 12 + dy, 8, 2, colour);
  buf.rect(14, HEAD_Y + 12 + dy, 2, 2, darken(colour, 0.24));
  if (view === "back") buf.rect(10, HEAD_Y + 4 + dy, 4, 4, colour);
}

function drawAntenna(buf: PixelBuf, a: Appearance, dy: number) {
  const light = swatchColor(SIGNAL_COLORS, a.signal);
  const top = a.hat === "beanie" ? HAIR_Y - 5 : a.hair === "mohawk" || a.hair === "spiky" || a.hair === "curly" ? HAIR_Y - 5 : HAIR_Y - 3;
  const y = top + dy;
  buf.rect(11, y + 3, 1, HAIR_Y + 3 - top - 3 + 1, PAL.metalDark);
  buf.rect(10, y, 3, 3, light);
  buf.set(10, y, lighten(light, 0.5));
  buf.set(12, y + 2, darken(light, 0.25));
}

function drawFrame(a: Appearance, view: View, pose: Pose): PixelBuf {
  const buf = new PixelBuf(AVATAR_FRAME_W, AVATAR_FRAME_H);
  const skin = swatchColor(SKIN_TONES, a.skin);
  const hair = tones(swatchColor(HAIR_COLORS, a.hairColor));
  const hairPalette = { h: hair.base, d: hair.dark, l: hair.light };
  const hat = tones(swatchColor(CLOTH_COLORS, a.hatColor));
  const hatPalette = { c: hat.base, k: hat.dark, l: hat.light, w: PAL.white };
  const dy = pose.bob;

  if (view === "front") stampMask(buf, HAIR_FRONT_BEHIND[a.hair], hairPalette, dy);
  drawArm(buf, a, skin, 16, dy + pose.farArm, true);
  drawLegs(buf, a, skin, view, pose);
  drawTorso(buf, a, skin, view, dy);
  drawAccessory(buf, a, view, dy, "body");
  if (pose.wave === 0) drawArm(buf, a, skin, 6, dy + pose.nearArm, false);
  drawHead(buf, skin, dy);

  if (view === "front") {
    drawFace(buf, a.eyes, skin, dy);
    stampMask(buf, HAIR_FRONT[a.hair], hairPalette, dy);
    if (a.hair === "curly") speckleHair(buf, hair.base, hair.light, dy);
    drawAccessory(buf, a, view, dy, "face");
    stampMask(buf, HAT_FRONT[a.hat], hatPalette, dy);
  } else {
    // Seen from behind, a scarf sits under the hair that falls over it.
    drawAccessory(buf, a, view, dy, "face");
    stampMask(buf, HAIR_BACK[a.hair], hairPalette, dy);
    if (a.hair === "curly") speckleHair(buf, hair.base, hair.light, dy);
    stampMask(buf, HAT_BACK[a.hat], hatPalette, dy);
  }
  if (a.hat === "helmet") drawHelmet(buf, hat.base, view, dy);
  if (pose.wave !== 0) drawWaveArm(buf, a, skin, dy, pose.wave);
  drawAntenna(buf, a, dy);
  buf.outline(PAL.ink);
  return buf;
}

function speckleHair(buf: PixelBuf, base: Color, light: Color, dy: number) {
  for (let y = HAIR_Y + dy; y < HAIR_Y + 12 + dy; y++) {
    for (let x = HAIR_X; x < HAIR_X + 16; x++) {
      if (buf.alphaAt(x, y) && buf.colorAt(x, y) === base && hash2(x, y - dy, 41) < 0.16) buf.set(x, y, light);
    }
  }
}

/** All animation frames for one appearance, laid out left to right. */
export function renderAvatarSheet(appearance: Appearance): PixelBuf {
  const sheet = new PixelBuf(AVATAR_FRAME_W * AVATAR_FRAME_COUNT, AVATAR_FRAME_H);
  const frames: [View, Pose][] = [
    ...IDLE.map((pose): [View, Pose] => ["front", pose]),
    ...WALK.map((pose): [View, Pose] => ["front", pose]),
    ...WAVE.map((pose): [View, Pose] => ["front", pose]),
    ...IDLE.map((pose): [View, Pose] => ["back", pose]),
    ...WALK.map((pose): [View, Pose] => ["back", pose]),
  ];
  frames.forEach(([view, pose], index) => {
    sheet.blit(drawFrame(appearance, view, pose), index * AVATAR_FRAME_W, 0);
  });
  return sheet;
}

/** A single standing frame, for portraits in menus. */
export function renderAvatarPortrait(appearance: Appearance): PixelBuf {
  return drawFrame(appearance, "front", REST);
}

/** Contact sheet used by scripts/anderzone-art-preview.cjs. */
export function previewAvatarSheet(): PixelBuf {
  const looks: Appearance[] = [DEFAULT_APPEARANCE];
  HAIR_STYLES.forEach((style, i) => {
    looks.push({
      ...DEFAULT_APPEARANCE,
      hair: style.id,
      hairColor: HAIR_COLORS[(i + 1) % HAIR_COLORS.length].id,
      skin: SKIN_TONES[i % SKIN_TONES.length].id,
      top: TOP_STYLES[i % TOP_STYLES.length].id,
      topColor: CLOTH_COLORS[(i * 3 + 2) % CLOTH_COLORS.length].id,
      bottom: ["pants", "shorts", "skirt"][i % 3],
      bottomColor: CLOTH_COLORS[(i * 5 + 1) % CLOTH_COLORS.length].id,
      eyes: ["classic", "wide", "sparkle", "sleepy", "happy"][i % 5],
      hat: HAT_STYLES[i % HAT_STYLES.length].id,
      accessory: ["none", "glasses", "backpack", "scarf"][i % 4],
      signal: SIGNAL_COLORS[i % SIGNAL_COLORS.length].id,
    });
  });
  const out = new PixelBuf(AVATAR_FRAME_W * AVATAR_FRAME_COUNT, AVATAR_FRAME_H * looks.length);
  looks.forEach((look, row) => out.blit(renderAvatarSheet(look), 0, row * AVATAR_FRAME_H));
  return out;
}
