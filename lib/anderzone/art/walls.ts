import { IsoModel, PixelBuf, darken, hash2, lighten, type Color } from "./pixel";
import { PAL } from "./palette";

/**
 * Interior rooms have two back walls: the left wall runs along x = 0 and the
 * right wall along y = 0. Positions along a wall are tile indexes counted
 * from the back corner.
 */
export type WallStyle = {
  color: Color;
  trim: Color;
  /** A doorway on the left wall at this tile. */
  doorCell?: number;
  doorColor?: Color;
  /** Windows by tile index. */
  leftWindows?: number[];
  rightWindows?: number[];
  /** Framed posters on the right wall by tile index. */
  posters?: number[];
};

export const WALL_HEIGHT = 40;
const THICK = 3;

function wallShader(style: WallStyle, side: "left" | "right") {
  const windows = (side === "left" ? style.leftWindows : style.rightWindows) ?? [];
  const posters = side === "right" ? style.posters ?? [] : [];
  const posterColours = [PAL.pink, PAL.cyan, PAL.signal, PAL.orange];
  return (u: number, v: number): Color => {
    const fu = Math.floor(u);
    const fv = Math.floor(v);
    const cell = Math.floor(fu / 16);
    const iu = fu - cell * 16;
    let color: Color;
    if (fv < 3) color = style.trim;
    else if (fv >= WALL_HEIGHT - 2) color = lighten(style.color, 0.3);
    else color = fu % 8 === 0 ? darken(style.color, 0.07) : style.color;

    if (side === "left" && style.doorCell === cell && iu >= 2 && iu < 14 && fv < 27) {
      const door = style.doorColor ?? PAL.pink;
      if (iu === 2 || iu === 13 || fv === 26) color = darken(door, 0.4);
      else if (fv >= 17 && fv < 23 && iu >= 5 && iu < 11) color = 0xbfeaff;
      else if (iu === 11 && (fv === 11 || fv === 12)) color = PAL.yellow;
      else color = door;
    }
    if (windows.includes(cell) && iu >= 2 && iu < 14 && fv >= 13 && fv < 30) {
      if (iu === 2 || iu === 13 || fv === 13 || fv === 29 || iu === 7 || iu === 8) color = PAL.white;
      else {
        // Night sky over the city, with a few stars.
        const star = hash2(fu, fv, 23) < 0.06;
        color = star ? PAL.white : fv > 23 ? 0x241a5e : fv > 18 ? 0x3a2a8a : 0x6a3fb0;
      }
    }
    if (posters.includes(cell) && iu >= 3 && iu < 13 && fv >= 14 && fv < 28) {
      const tint = posterColours[cell % posterColours.length];
      if (iu === 3 || iu === 12 || fv === 14 || fv === 27) color = PAL.ink;
      else if (Math.hypot(iu - 8, fv - 21) < 3) color = PAL.white;
      else color = tint;
    }
    return color;
  };
}

export type WallSprite = { buf: PixelBuf; ox: number; oy: number };

export function renderWalls(w: number, d: number, style: WallStyle): WallSprite {
  const pad = 2;
  const footW = w * 16;
  const footD = d * 16;
  const ox = footD + THICK + pad;
  const oy = WALL_HEIGHT + THICK + pad;
  const model = new IsoModel(footW + footD + THICK * 2 + pad * 2, (footW + footD) / 2 + WALL_HEIGHT + THICK * 2 + pad * 2, ox, oy);
  const cap = lighten(style.color, 0.4);
  const left = wallShader(style, "left");
  const right = wallShader(style, "right");

  model.box(-THICK, -THICK, 0, THICK, THICK, WALL_HEIGHT, { top: cap, left: style.color, right: style.color });
  model.box(-THICK, 0, 0, THICK, footD, WALL_HEIGHT, {
    top: cap,
    left: darken(style.color, 0.3),
    right: (u, v) => darken(left(u, v), 0.14),
  });
  model.box(0, -THICK, 0, footW, THICK, WALL_HEIGHT, {
    top: cap,
    left: right,
    right: darken(style.color, 0.3),
  });
  model.buf.outline(PAL.ink);
  return { buf: model.buf, ox, oy };
}
