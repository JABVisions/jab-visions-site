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
