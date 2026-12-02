import type { EmoteId } from "../emotes";
import { PAL } from "./palette";
import { PixelBuf, type Color } from "./pixel";

/** Small effect sprites: emote bubbles, shadows and the quest pointer. */

const ICONS: Record<EmoteId, { rows: string[]; palette: Record<string, Color> }> = {
  wave: {
    rows: [
      "..s.s.s..",
      "..s.s.s.s",
      "..s.s.s.s",
      "s.sssss.s",
      "s.sssssss",
      "sssssssss",
      ".sssssss.",
      "..sssss..",
      "..sssss..",
    ],
    palette: { s: 0xffc56b },
  },
  heart: {
    rows: [
      ".........",
      ".pp...pp.",
      "pwpp.pppp",
      "pwppppppp",
      "ppppppppp",
      ".ppppppp.",
      "..ppppp..",
      "...ppp...",
      "....p....",
    ],
    palette: { p: PAL.pink, w: PAL.white },
  },
  laugh: {
    rows: [
      "..yyyyy..",
      ".yyyyyyy.",
      "yykyyykyy",
      "ykykykyky",
      "yyyyyyyyy",
      "ykkkkkkky",
      "yykrrrkyy",
      ".yykkkyy.",
      "..yyyyy..",
    ],
    palette: { y: PAL.yellow, k: PAL.ink, r: PAL.red },
  },
  wow: {
    rows: [
      "...ooo...",
      "...ooo...",
      "...ooo...",
      "...ooo...",
      "...ooo...",
      "....o....",
      ".........",
      "...ooo...",
      "...ooo...",
    ],
    palette: { o: PAL.orange },
  },
  music: {
    rows: [
      "...ccccc.",
      "...ccccc.",
      "...c...c.",
      "...c...c.",
      "...c...c.",
      ".ccc.ccc.",
      "cccc.cccc",
      "cccc.cccc",
      ".cc...cc.",
    ],
    palette: { c: PAL.violet },
  },
  zzz: {
    rows: [
      "bbbb.....",
      "..b......",
      ".b..bbbb.",
      "bbbb..b..",
      ".....b...",
      "....bbbb.",
      ".bbb.....",
      "..b......",
      ".bbb.....",
    ],
    palette: { b: 0x4a6ae8 },
  },
};

export const EMOTE_ICON_SIZE = 9;

export function renderEmoteIcon(id: EmoteId): PixelBuf {
  const buf = new PixelBuf(EMOTE_ICON_SIZE, EMOTE_ICON_SIZE);
  const icon = ICONS[id];
  buf.sprite(icon.rows, icon.palette, 0, 0);
  return buf;
}

export const BUBBLE_W = 17;
export const BUBBLE_H = 19;

/** A speech bubble with the emote icon inside and a tail pointing down at its centre. */
export function renderEmoteBubble(id: EmoteId): PixelBuf {
  const buf = new PixelBuf(BUBBLE_W, BUBBLE_H);
  for (let y = 1; y < 14; y++) {
    for (let x = 1; x < BUBBLE_W - 1; x++) {
      const corner = (x === 1 || x === BUBBLE_W - 2) && (y === 1 || y === 13);
      if (!corner) buf.set(x, y, PAL.white);
    }
  }
  buf.rect(7, 14, 3, 1, PAL.white);
  buf.rect(8, 15, 1, 1, PAL.white);
  buf.blit(renderEmoteIcon(id), 4, 3);
  buf.outline(PAL.ink);
  return buf;
}

/** Soft oval ground shadow, w pixels wide. */
export function renderShadow(w: number): PixelBuf {
  const h = Math.max(3, Math.round(w / 2.4));
  const buf = new PixelBuf(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = (x + 0.5 - w / 2) / (w / 2);
      const ny = (y + 0.5 - h / 2) / (h / 2);
      if (nx * nx + ny * ny <= 1) buf.set(x, y, PAL.ink, 90);
    }
  }
  return buf;
}

/** Downward arrow that hovers over the next quest target. */
export function renderQuestArrow(): PixelBuf {
  const buf = new PixelBuf(11, 12);
  buf.sprite(
    [
      "..sssss..",
      "..sssss..",
      "..sssss..",
      "..sssss..",
      "sssssssss",
      ".sssssss.",
      "..sssss..",
      "...sss...",
      "....s....",
    ],
    { s: PAL.signal },
    1,
    1
  );
  buf.outline(PAL.ink);
  return buf;
}

/** Tiny heart that floats up when a Dooboo is petted. */
export function renderHeart(): PixelBuf {
  const buf = new PixelBuf(9, 8);
  buf.sprite(["pp.pp", "ppppp", "ppppp", ".ppp.", "..p.."], { p: PAL.pink }, 2, 1);
  buf.outline(PAL.ink);
  return buf;
}

const PAD_SCREEN = 0x140c36;
const PAD_FRAME = 0xc9c2f2;
const PAD_VIOLET = 0xa98bff;

/** The Drop Pad as a HUD icon: a tablet showing the Orb with a Space on each side. */
export const DROP_PAD_ICON_W = 15;
export const DROP_PAD_ICON_H = 13;

export function renderDropPadIcon(): PixelBuf {
  const buf = new PixelBuf(DROP_PAD_ICON_W, DROP_PAD_ICON_H);
  buf.sprite(
    [
      "mmmmmmmmmmmmm",
      "msssssssssssm",
      "mssssscsssssm",
      "msssssssssssm",
      "mssssLLLssssm",
      "mspssLWLssvsm",
      "mssssLLLssssm",
      "msssssssssssm",
      "mssssstsssssm",
      "msssssssssssm",
      "mmmmmmmmmmmmm",
    ],
    { m: PAD_FRAME, s: PAD_SCREEN, L: PAL.signal, W: PAL.white, c: PAL.cyan, p: PAL.pink, v: PAD_VIOLET, t: PAL.mint },
    1,
    1
  );
  buf.outline(PAL.ink);
  return buf;
}

/** The handheld device an Ander holds while their Drop Pad is open. */
export const PAD_DEVICE_W = 9;
export const PAD_DEVICE_H = 7;

export function renderPadDevice(): PixelBuf {
  const buf = new PixelBuf(PAD_DEVICE_W, PAD_DEVICE_H);
  buf.sprite(["mmmmmmm", "msssssm", "mssLssm", "msssssm", "mmmmmmm"], { m: PAD_FRAME, s: PAD_SCREEN, L: PAL.signal }, 1, 1);
  buf.outline(PAL.ink);
  return buf;
}

/**
 * The glowing projection that floats over an Ander using their Drop Pad:
 * a see-through panel with the Orb, and a beam down to the device.
 */
export const PAD_HOLO_W = 17;
export const PAD_HOLO_H = 15;
export const PAD_HOLO_FRAMES = 4;

export function renderPadHoloSheet(): PixelBuf {
  const sheet = new PixelBuf(PAD_HOLO_W * PAD_HOLO_FRAMES, PAD_HOLO_H);
  for (let frame = 0; frame < PAD_HOLO_FRAMES; frame++) {
    const buf = new PixelBuf(PAD_HOLO_W, PAD_HOLO_H);
    // Panel body: x 2..14, y 1..9.
    buf.rect(2, 1, 13, 9, 0x2a8fd0, 150);
    for (let x = 2; x <= 14; x++) {
      buf.set(x, 1, PAL.cyan);
      buf.set(x, 9, PAL.cyan);
    }
    for (let y = 1; y <= 9; y++) {
      buf.set(2, y, PAL.cyan);
      buf.set(14, y, PAL.cyan);
    }
    // A scanline drifts down the panel.
    const scan = 2 + ((frame * 2) % 7);
    buf.rect(3, scan, 11, 1, PAL.white, 70);
    // The Orb and its four Spaces.
    buf.rect(7, 4, 3, 3, PAL.signal);
    buf.set(8, 5, PAL.white);
    buf.set(8, 2, PAL.cyan);
    buf.set(8, 8, PAL.mint);
    buf.set(4, 5, PAL.pink);
    buf.set(12, 5, PAD_VIOLET);
    buf.outline(PAL.ink, 170);
    // Beam.
    const beam = frame % 2 === 0 ? 150 : 105;
    buf.rect(6, 10, 5, 1, PAL.cyan, beam);
    buf.rect(7, 11, 3, 1, PAL.cyan, beam - 20);
    buf.rect(7, 12, 3, 1, PAL.cyan, beam - 45);
    buf.rect(8, 13, 1, 1, PAL.cyan, beam - 60);
    sheet.blit(buf, frame * PAD_HOLO_W, 0);
  }
  return sheet;
}
