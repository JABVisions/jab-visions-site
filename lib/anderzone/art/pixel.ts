/**
 * A tiny software pixel renderer. All ANDERZONE art is drawn in code into
 * plain RGBA buffers, so it has no DOM dependency: the browser turns buffers
 * into textures, and Node can render the same buffers for checks and previews.
 */

export type Color = number; // 0xRRGGBB

export function rgb(color: Color): [number, number, number] {
  return [(color >> 16) & 255, (color >> 8) & 255, color & 255];
}

export function mix(a: Color, b: Color, t: number): Color {
  const [ar, ag, ab] = rgb(a);
  const [br, bg, bb] = rgb(b);
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}

export function lighten(color: Color, t: number): Color {
  return mix(color, 0xffffff, t);
}

export function darken(color: Color, t: number): Color {
  return mix(color, 0x0b0620, t);
}

export function parseHex(hex: string, fallback: Color = 0xff4fd8): Color {
  const clean = hex.trim().replace(/^#/, "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return fallback;
  return parseInt(full, 16);
}

export function toHex(color: Color): string {
  return `#${color.toString(16).padStart(6, "0")}`;
}

/** Deterministic 0..1 hash for speckle and texture, stable across runs. */
export function hash2(x: number, y: number, seed = 0): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export class PixelBuf {
  readonly w: number;
  readonly h: number;
  readonly data: Uint8ClampedArray;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.data = new Uint8ClampedArray(w * h * 4);
  }

  inside(x: number, y: number) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  alphaAt(x: number, y: number): number {
    if (!this.inside(x, y)) return 0;
    return this.data[(y * this.w + x) * 4 + 3];
  }

  colorAt(x: number, y: number): Color {
    if (!this.inside(x, y)) return 0;
    const i = (y * this.w + x) * 4;
    return (this.data[i] << 16) | (this.data[i + 1] << 8) | this.data[i + 2];
  }

  /** Write one pixel. Alpha below 255 blends over what is already there. */
  set(x: number, y: number, color: Color, alpha = 255) {
    x |= 0;
    y |= 0;
    if (!this.inside(x, y) || alpha <= 0) return;
    const i = (y * this.w + x) * 4;
    const d = this.data;
    const r = (color >> 16) & 255;
    const g = (color >> 8) & 255;
    const b = color & 255;
    if (alpha >= 255 || d[i + 3] === 0) {
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = alpha;
      return;
    }
    const a = alpha / 255;
    const da = d[i + 3] / 255;
    const outA = a + da * (1 - a);
    d[i] = Math.round((r * a + d[i] * da * (1 - a)) / outA);
    d[i + 1] = Math.round((g * a + d[i + 1] * da * (1 - a)) / outA);
    d[i + 2] = Math.round((b * a + d[i + 2] * da * (1 - a)) / outA);
    d[i + 3] = Math.round(outA * 255);
  }

  clearPixel(x: number, y: number) {
    if (!this.inside(x, y)) return;
    const i = (y * this.w + x) * 4;
    this.data[i] = this.data[i + 1] = this.data[i + 2] = this.data[i + 3] = 0;
  }

  rect(x: number, y: number, w: number, h: number, color: Color, alpha = 255) {
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) this.set(xx, yy, color, alpha);
    }
  }

  line(x0: number, y0: number, x1: number, y1: number, color: Color, alpha = 255) {
    x0 |= 0;
    y0 |= 0;
    x1 |= 0;
    y1 |= 0;
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.set(x0, y0, color, alpha);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  /** Filled ellipse. Radii may be fractional (x.5) to get even-width shapes. */
  ellipse(cx: number, cy: number, rx: number, ry: number, color: Color, alpha = 255) {
    const x0 = Math.floor(cx - rx);
    const x1 = Math.ceil(cx + rx);
    const y0 = Math.floor(cy - ry);
    const y1 = Math.ceil(cy + ry);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const nx = (x + 0.5 - cx) / rx;
        const ny = (y + 0.5 - cy) / ry;
        if (nx * nx + ny * ny <= 1) this.set(x, y, color, alpha);
      }
    }
  }

  /**
   * Stamp an ASCII sprite. Each character looks up a colour in the palette;
   * "." and " " are transparent. Rows may differ in length.
   */
  sprite(rows: readonly string[], palette: Record<string, Color>, ox: number, oy: number, flipX = false) {
    const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y];
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch === "." || ch === " ") continue;
        const color = palette[ch];
        if (color === undefined) continue;
        this.set(ox + (flipX ? width - 1 - x : x), oy + y, color);
      }
    }
  }

  blit(src: PixelBuf, dx: number, dy: number, options: { flipX?: boolean; alpha?: number } = {}) {
    const { flipX = false, alpha = 255 } = options;
    for (let y = 0; y < src.h; y++) {
      for (let x = 0; x < src.w; x++) {
        const a = src.alphaAt(x, y);
        if (a === 0) continue;
        const tx = dx + (flipX ? src.w - 1 - x : x);
        this.set(tx, dy + y, src.colorAt(x, y), Math.round((a * alpha) / 255));
      }
    }
  }

  /** Recolour every opaque pixel, keeping alpha. Used for ghosts and silhouettes. */
  tinted(color: Color, amount: number): PixelBuf {
    const out = new PixelBuf(this.w, this.h);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const a = this.alphaAt(x, y);
        if (a === 0) continue;
        out.set(x, y, mix(this.colorAt(x, y), color, amount), a);
      }
    }
    return out;
  }

  /**
   * Add a 1px outline around the opaque silhouette. The buffer needs a clear
   * 1px margin for the outline to land in.
   */
  outline(color: Color, alpha = 255) {
    const marks: number[] = [];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (this.alphaAt(x, y) !== 0) continue;
        if (
          this.alphaAt(x - 1, y) > 127 ||
          this.alphaAt(x + 1, y) > 127 ||
          this.alphaAt(x, y - 1) > 127 ||
          this.alphaAt(x, y + 1) > 127
        ) {
          marks.push(x, y);
        }
      }
    }
    for (let i = 0; i < marks.length; i += 2) this.set(marks[i], marks[i + 1], color, alpha);
    return this;
  }

  /** Smallest box containing every non-transparent pixel, or null when empty. */
  bounds(): { x: number; y: number; w: number; h: number } | null {
    let minX = this.w;
    let minY = this.h;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (this.alphaAt(x, y) === 0) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (maxX < 0) return null;
    return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  }
}

/** A face is a flat colour or a shader over the face's own (u, v) pixels. */
export type FaceShader = (u: number, v: number) => Color | null;
export type Face = Color | FaceShader;

export type Material = {
  /** Upward face. u runs along +x, v along +y. */
  top: Face;
  /** Face looking down-left (+y). u runs along +x, v is height from the base. */
  left: Face;
  /** Face looking down-right (+x). u runs along +y, v is height from the base. */
  right: Face;
};

/** Standard three-tone shading for a single base colour. */
export function solid(color: Color): Material {
  return { top: lighten(color, 0.16), left: color, right: darken(color, 0.22) };
}

function shade(face: Face, u: number, v: number): Color | null {
  return typeof face === "number" ? face : face(u, v);
}

/**
 * Draws axis-aligned boxes in 2:1 isometric with a depth buffer, one pixel at
 * a time. Model units are pixels: 16 units span one tile along x or y, and
 * one unit of z is one screen pixel of height.
 *
 * Each pixel is mapped back onto the face it would hit, so edges land on a
 * clean 2:1 stair and faces can be textured by (u, v) without any resampling.
 */
export class IsoModel {
  readonly buf: PixelBuf;
  private readonly depth: Float32Array;
  /** Screen position of model (0,0,0) inside the buffer. */
  readonly originX: number;
  readonly originY: number;

  constructor(w: number, h: number, originX: number, originY: number) {
    this.buf = new PixelBuf(w, h);
    this.depth = new Float32Array(w * h).fill(-Infinity);
    this.originX = originX;
    this.originY = originY;
  }

  private plot(px: number, py: number, depth: number, color: Color | null) {
    if (color === null || !this.buf.inside(px, py)) return;
    const i = py * this.buf.w + px;
    if (depth < this.depth[i]) return;
    this.depth[i] = depth;
    this.buf.set(px, py, color);
  }

  box(x: number, y: number, z: number, w: number, d: number, h: number, material: Material) {
    const x1 = x + w;
    const y1 = y + d;
    const z1 = z + h;
    const minPx = Math.floor(this.originX + (x - y1)) - 1;
    const maxPx = Math.ceil(this.originX + (x1 - y)) + 1;
    const minPy = Math.floor(this.originY + (x + y) / 2 - z1) - 1;
    const maxPy = Math.ceil(this.originY + (x1 + y1) / 2 - z) + 1;

    for (let py = minPy; py <= maxPy; py++) {
      for (let px = minPx; px <= maxPx; px++) {
        const sx = px + 0.5 - this.originX;
        const sy = py + 0.5 - this.originY;

        // Top face (z = z1).
        const tx = sy + z1 + sx / 2;
        const ty = sy + z1 - sx / 2;
        if (tx >= x && tx < x1 && ty >= y && ty < y1) {
          this.plot(px, py, tx + ty + z1, shade(material.top, tx - x, ty - y));
          continue;
        }
        // Left face (y = y1).
        const lx = sx + y1;
        const lz = (lx + y1) / 2 - sy;
        if (lx >= x && lx < x1 && lz >= z && lz < z1) {
          this.plot(px, py, lx + y1 + lz, shade(material.left, lx - x, lz - z));
          continue;
        }
        // Right face (x = x1).
        const ry = x1 - sx;
        const rz = (x1 + ry) / 2 - sy;
        if (ry >= y && ry < y1 && rz >= z && rz < z1) {
          this.plot(px, py, x1 + ry + rz, shade(material.right, ry - y, rz - z));
        }
      }
    }
  }

  /**
   * A rounded blob (foliage, lamps, cushions) centred on a model point.
   * Drawn as a shaded screen-space ellipse that still depth-tests.
   */
  blob(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    color: Color,
    options: { speckle?: number; seed?: number; depthBias?: number } = {}
  ) {
    const { speckle = 0, seed = 0, depthBias = 0 } = options;
    const sx = this.originX + (cx - cy);
    const sy = this.originY + (cx + cy) / 2 - cz;
    const depth = cx + cy + cz + depthBias;
    const light = lighten(color, 0.2);
    const dark = darken(color, 0.24);
    for (let py = Math.floor(sy - ry); py <= Math.ceil(sy + ry); py++) {
      for (let px = Math.floor(sx - rx); px <= Math.ceil(sx + rx); px++) {
        const nx = (px + 0.5 - sx) / rx;
        const ny = (py + 0.5 - sy) / ry;
        if (nx * nx + ny * ny > 1) continue;
        // Light comes from the upper left.
        const lit = -nx * 0.55 - ny * 0.8;
        let c = lit > 0.35 ? light : lit < -0.3 ? dark : color;
        if (speckle > 0 && hash2(px, py, seed) < speckle) c = lit > 0 ? lighten(c, 0.14) : darken(c, 0.14);
        this.plot(px, py, depth, c);
      }
    }
  }

  /** Stamp flat pixels at a model point, e.g. a glow or a decal that faces the camera. */
  stamp(cx: number, cy: number, cz: number, rows: readonly string[], palette: Record<string, Color>, depthBias = 0) {
    const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
    const sx = Math.round(this.originX + (cx - cy) - width / 2);
    const sy = Math.round(this.originY + (cx + cy) / 2 - cz - rows.length);
    const depth = cx + cy + cz + depthBias;
    for (let y = 0; y < rows.length; y++) {
      for (let x = 0; x < rows[y].length; x++) {
        const ch = rows[y][x];
        if (ch === "." || ch === " ") continue;
        const color = palette[ch];
        if (color !== undefined) this.plot(sx + x, sy + y, depth, color);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Face shaders
// ---------------------------------------------------------------------------

export function speckled(base: Color, alt: Color, density: number, seed = 0): FaceShader {
  return (u, v) => (hash2(Math.floor(u), Math.floor(v), seed) < density ? alt : base);
}

/** Horizontal bands, e.g. siding, shelves, drawers. */
export function banded(base: Color, lineColor: Color, every: number, offset = 0): FaceShader {
  return (_u, v) => ((Math.floor(v) + offset) % every === 0 ? lineColor : base);
}

/** A grid of lit windows on a wall face. */
export function windowed(
  wall: Color,
  glass: Color,
  options: { cols: number; rows: number; width: number; height: number; marginU: number; marginV: number; gapU: number; gapV: number; frame?: Color; dark?: Color; seed?: number }
): FaceShader {
  const { cols, rows, width, height, marginU, marginV, gapU, gapV, frame, dark, seed = 0 } = options;
  return (u, v) => {
    const fu = Math.floor(u) - marginU;
    const fv = Math.floor(v) - marginV;
    if (fu < 0 || fv < 0) return wall;
    const col = Math.floor(fu / (width + gapU));
    const row = Math.floor(fv / (height + gapV));
    if (col >= cols || row >= rows) return wall;
    const iu = fu - col * (width + gapU);
    const iv = fv - row * (height + gapV);
    if (iu >= width || iv >= height) return wall;
    if (frame !== undefined && (iu === 0 || iv === height - 1)) return frame;
    if (dark !== undefined && hash2(col, row, seed) < 0.3) return dark;
    return iv >= height - 2 ? lighten(glass, 0.25) : glass;
  };
}

/** One rectangle of another colour on a face: doors, screens, signs, panels. */
export function panel(
  base: Face,
  rect: { u: number; v: number; w: number; h: number },
  fill: Face
): FaceShader {
  return (u, v) => {
    const fu = Math.floor(u);
    const fv = Math.floor(v);
    if (fu >= rect.u && fu < rect.u + rect.w && fv >= rect.v && fv < rect.v + rect.h) {
      return shade(fill, fu - rect.u, fv - rect.v);
    }
    return shade(base, u, v);
  };
}

/** Outline the rim of a face one pixel in, for trims and bevels. */
export function trimmed(base: Face, trim: Color, w: number, h: number): FaceShader {
  return (u, v) => {
    const fu = Math.floor(u);
    const fv = Math.floor(v);
    if (fu === 0 || fv === 0 || fu === w - 1 || fv === h - 1) return trim;
    return shade(base, u, v);
  };
}
