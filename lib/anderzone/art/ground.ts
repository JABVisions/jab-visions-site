import { IsoModel, PixelBuf, darken, hash2, lighten, mix, type Color } from "./pixel";
import { PAL } from "./palette";

/**
 * Ground tiles are one character each in a room's map rows:
 *   .  void (no floor)        g  grass            G  meadow (darker grass)
 *   p  plaza paving           P  plaza inlay      r  path
 *   n  neon strip             w  water            s  sand
 *   t  transit pad            x  sealed hatch     f  wood floor
 *   m  metal floor            c  carpet           k  checker tile
 */
export type TileChar = "." | "g" | "G" | "p" | "P" | "r" | "n" | "w" | "s" | "t" | "x" | "f" | "m" | "c" | "k";

const SLAB_DEPTH = 6;

type TileContext = {
  i: number;
  j: number;
  /** Tile character at an offset from this cell. */
  near: (di: number, dj: number) => string;
};

type TileShader = (u: number, v: number, ctx: TileContext) => Color;

const grass =
  (base: Color): TileShader =>
  (u, v, { i, j }) => {
    const gu = i * 16 + Math.floor(u);
    const gv = j * 16 + Math.floor(v);
    const n = hash2(gu, gv, 7);
    // One small flower on roughly one tile in six.
    const cell = hash2(i, j, 31);
    if (cell < 0.16) {
      const fx = 3 + Math.floor(hash2(i, j, 32) * 10);
      const fy = 3 + Math.floor(hash2(i, j, 33) * 10);
      const du = Math.floor(u) - fx;
      const dv = Math.floor(v) - fy;
      if (du === 0 && dv === 0) return PAL.yellow;
      if (Math.abs(du) + Math.abs(dv) === 1) return cell < 0.08 ? PAL.pink : PAL.white;
    }
    if (n < 0.07) return lighten(base, 0.22);
    if (n < 0.16) return darken(base, 0.14);
    return base;
  };

const paving =
  (base: Color, size: number): TileShader =>
  (u, v, { i, j }) => {
    const fu = Math.floor(u);
    const fv = Math.floor(v);
    if (fu % size === 0 || fv % size === 0) return darken(base, 0.2);
    const block = hash2(i * 2 + Math.floor(fu / size), j * 2 + Math.floor(fv / size), 11);
    const tone = block < 0.3 ? lighten(base, 0.07) : block > 0.75 ? darken(base, 0.06) : base;
    if (fu % size === 1 || fv % size === 1) return lighten(tone, 0.1);
    return tone;
  };

const SHADERS: Record<string, TileShader> = {
  g: grass(PAL.grass),
  G: grass(PAL.grassDark),
  p: paving(PAL.stone, 16),
  P: paving(0xb09cf0, 8),
  r: paving(0x5a4d94, 8),
  n: (u, v, ctx) => {
    const base = paving(0x3b2f73, 8)(u, v, ctx);
    const fu = Math.floor(u);
    const fv = Math.floor(v);
    const alongX = ctx.near(1, 0) === "n" || ctx.near(-1, 0) === "n";
    const alongY = ctx.near(0, 1) === "n" || ctx.near(0, -1) === "n";
    const onX = fv === 7 || fv === 8;
    const onY = fu === 7 || fu === 8;
    if ((alongX && onX) || (alongY && onY) || (!alongX && !alongY && onX && onY)) return PAL.cyan;
    const nearX = fv === 6 || fv === 9;
    const nearY = fu === 6 || fu === 9;
    if ((alongX && nearX) || (alongY && nearY)) return mix(base, PAL.cyan, 0.35);
    return base;
  },
  w: (u, v, { i, j, near }) => {
    const fu = Math.floor(u);
    const fv = Math.floor(v);
    const gu = i * 16 + fu;
    const gv = j * 16 + fv;
    // Foam where the water meets a bank.
    if ((fu < 2 && near(-1, 0) !== "w") || (fv < 2 && near(0, -1) !== "w")) return 0xbfe6ff;
    const wave = (gu + gv * 3) % 14;
    if (wave < 2 && hash2(Math.floor(gu / 5), Math.floor(gv / 3), 5) < 0.55) return 0x8fc0ff;
    return hash2(gu, gv, 3) < 0.05 ? darken(PAL.water, 0.14) : PAL.water;
  },
  s: (u, v, { i, j }) => {
    const n = hash2(i * 16 + Math.floor(u), j * 16 + Math.floor(v), 9);
    return n < 0.08 ? darken(PAL.sand, 0.14) : n > 0.94 ? lighten(PAL.sand, 0.3) : PAL.sand;
  },
  t: (u, v) => {
    const du = Math.abs(Math.floor(u) - 7.5);
    const dv = Math.abs(Math.floor(v) - 7.5);
    const ring = Math.max(du, dv);
    if (ring > 7) return 0x2a2158;
    if (ring === 5.5) return PAL.mint;
    if (ring === 4.5 || ring === 6.5) return mix(0x2a2158, PAL.mint, 0.4);
    if (ring < 2) return PAL.white;
    if (ring < 3) return PAL.mint;
    return 0x1e1746;
  },
  x: (u, v) => {
    const fu = Math.floor(u);
    const fv = Math.floor(v);
    if (fu < 2 || fv < 2 || fu > 13 || fv > 13) return PAL.stoneDark;
    if (fu === 2 || fv === 2 || fu === 13 || fv === 13) return PAL.ink;
    if (fu === 7 || fu === 8 || fv === 7 || fv === 8) return PAL.pink;
    if ((fu === 4 || fu === 11) && (fv === 4 || fv === 11)) return 0x9aa2d0;
    return hash2(fu, fv, 21) < 0.1 ? 0x333a66 : 0x2a3058;
  },
  f: (u, v, { i, j }) => {
    const fu = Math.floor(u);
    const fv = Math.floor(v);
    const plank = j * 4 + Math.floor(fv / 4);
    if (fv % 4 === 0) return PAL.woodDark;
    const joint = Math.floor(hash2(plank, 0, 13) * 16);
    if ((i * 16 + fu + joint) % 24 === 0) return PAL.woodDark;
    const tone = hash2(plank, Math.floor((i * 16 + fu + joint) / 24), 14);
    return tone < 0.35 ? lighten(PAL.wood, 0.1) : tone > 0.8 ? darken(PAL.wood, 0.08) : PAL.wood;
  },
  m: (u, v) => {
    const fu = Math.floor(u);
    const fv = Math.floor(v);
    if (fu === 0 || fv === 0) return darken(PAL.metalDark, 0.3);
    if (fu === 1 || fv === 1) return lighten(PAL.metal, 0.12);
    if ((fu === 3 || fu === 13) && (fv === 3 || fv === 13)) return lighten(PAL.metal, 0.3);
    return PAL.metal;
  },
  c: (u, v, { i, j }) => {
    const gu = i * 16 + Math.floor(u);
    const gv = j * 16 + Math.floor(v);
    const base = 0x5b3fb0;
    if ((gu + gv) % 8 === 0 && gu % 4 === 0) return lighten(base, 0.25);
    return hash2(gu, gv, 17) < 0.12 ? darken(base, 0.12) : base;
  },
  k: (u, v, { i, j }) => {
    const cu = Math.floor((i * 16 + Math.floor(u)) / 8);
    const cv = Math.floor((j * 16 + Math.floor(v)) / 8);
    const base = (cu + cv) % 2 === 0 ? PAL.cream : 0xffc9e6;
    const fu = Math.floor(u) % 8;
    const fv = Math.floor(v) % 8;
    return fu === 0 || fv === 0 ? darken(base, 0.12) : base;
  },
};

export type GroundSprite = {
  buf: PixelBuf;
  /** Pixel inside buf where grid (0, 0) sits. */
  ox: number;
  oy: number;
};

export function renderGround(rows: readonly string[]): GroundSprite {
  const h = rows.length;
  const w = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const pad = 2;
  const ox = h * 16 + pad;
  const oy = pad;
  const model = new IsoModel((w + h) * 16 + pad * 2, (w + h) * 8 + SLAB_DEPTH + pad * 2, ox, oy);
  const at = (i: number, j: number) => (j < 0 || j >= h || i < 0 ? "." : rows[j][i] ?? ".");

  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const ch = at(i, j);
      const shader = SHADERS[ch];
      if (!shader) continue;
      const ctx: TileContext = { i, j, near: (di, dj) => at(i + di, j + dj) };
      const liquid = ch === "w";
      model.box(i * 16, j * 16, -SLAB_DEPTH, 16, 16, SLAB_DEPTH, {
        top: (u, v) => shader(u, v, ctx),
        left: (_u, v) => (liquid ? darken(PAL.water, 0.3) : v >= SLAB_DEPTH - 1 ? lighten(PAL.slab, 0.2) : PAL.slab),
        right: (_u, v) =>
          liquid ? darken(PAL.water, 0.45) : v >= SLAB_DEPTH - 1 ? PAL.slab : darken(PAL.slab, 0.3),
      });
    }
  }
  return { buf: model.buf, ox, oy };
}
