import { IsoModel, PixelBuf, darken, lighten, type Color } from "./pixel";
import { PAL } from "./palette";

/** Flag bit: a colour marked with glow() is drawn unshaded (screens, neon, lamps). */
const GLOW_BIT = 0x1000000;

export function glow(color: Color): Color {
  return color | GLOW_BIT;
}

export type Rot = 0 | 1 | 2 | 3;

/** Unshaded surface colour, flat or per pixel. Return null for a see-through pixel. */
export type Albedo = Color | ((u: number, v: number) => Color | null);

/**
 * Faces are named by the direction they look at rotation 0: `py` is the
 * front-left face, `px` the front-right, `ny` and `nx` the two back faces that
 * only become visible when the model is rotated. On every side face u runs
 * left to right as seen from outside and v is height above the box's base.
 */
export type BoxFaces =
  | Albedo
  | { all?: Albedo; top?: Albedo; py?: Albedo; px?: Albedo; ny?: Albedo; nx?: Albedo };

export type ModelSprite = {
  buf: PixelBuf;
  /** Pixel inside buf where the footprint's back corner (grid origin) sits. */
  ox: number;
  oy: number;
  /** Footprint in tiles after rotation. */
  w: number;
  d: number;
};

function sample(face: Albedo, u: number, v: number): Color | null {
  return typeof face === "number" ? face : face(u, v);
}

function lit(color: Color | null, light: "top" | "left" | "right"): Color | null {
  if (color === null) return null;
  if (color & GLOW_BIT) return color & 0xffffff;
  if (light === "top") return lighten(color, 0.16);
  if (light === "right") return darken(color, 0.22);
  return color;
}

function pickFace(faces: BoxFaces, key: "top" | "py" | "px" | "ny" | "nx"): Albedo {
  if (typeof faces === "number" || typeof faces === "function") return faces;
  return faces[key] ?? faces.all ?? PAL.stone;
}

const LEFT_FACE = ["py", "px", "ny", "nx"] as const;
const RIGHT_FACE = ["px", "ny", "nx", "py"] as const;

/**
 * Draws a model out of boxes and blobs in footprint-local pixels (16 per
 * tile), rotated in quarter turns. Rotation swaps which faces are visible, so
 * one definition yields all four views of a piece of furniture.
 */
export class Builder {
  constructor(
    private readonly model: IsoModel,
    private readonly footW: number,
    private readonly footD: number,
    private readonly rot: Rot
  ) {}

  private place(x: number, y: number, w: number, d: number) {
    let fw = this.footW;
    let fd = this.footD;
    for (let k = 0; k < this.rot; k++) {
      [x, y, w, d] = [fd - y - d, x, d, w];
      [fw, fd] = [fd, fw];
    }
    return { x, y, w, d };
  }

  box(x: number, y: number, z: number, w: number, d: number, h: number, faces: BoxFaces) {
    const placed = this.place(x, y, w, d);
    const rot = this.rot;
    const top = pickFace(faces, "top");
    const left = pickFace(faces, LEFT_FACE[rot]);
    const right = pickFace(faces, RIGHT_FACE[rot]);
    this.model.box(placed.x, placed.y, z, placed.w, placed.d, h, {
      top: (u, v) => {
        // Undo the rotation so the top keeps its authored orientation.
        let au = u;
        let av = v;
        if (rot === 1) [au, av] = [v, d - u];
        else if (rot === 2) [au, av] = [w - u, d - v];
        else if (rot === 3) [au, av] = [w - v, u];
        return lit(sample(top, au, av), "top");
      },
      left: (u, v) => lit(sample(left, u, v), "left"),
      right: (u, v) => lit(sample(right, placed.d - u, v), "right"),
    });
  }

  private point(x: number, y: number) {
    const placed = this.place(x, y, 0, 0);
    return { x: placed.x, y: placed.y };
  }

  blob(
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    color: Color,
    options: { speckle?: number; seed?: number; depthBias?: number } = {}
  ) {
    const p = this.point(x, y);
    this.model.blob(p.x, p.y, z, rx, ry, color & 0xffffff, options);
  }

  stamp(x: number, y: number, z: number, rows: readonly string[], palette: Record<string, Color>, depthBias = 0) {
    const p = this.point(x, y);
    this.model.stamp(p.x, p.y, z, rows, palette, depthBias);
  }
}

export type ModelOptions = {
  /** Footprint in tiles at rotation 0. */
  w: number;
  d: number;
  /** Tallest point in pixels, used to size the canvas. */
  height: number;
  rot?: Rot;
  /** Extra room around the footprint for parts that overhang it. */
  pad?: number;
  outline?: boolean;
};

export function makeModel(options: ModelOptions, draw: (b: Builder) => void): ModelSprite {
  const { w, d, height, rot = 0, pad = 2, outline = true } = options;
  const footW = w * 16;
  const footD = d * 16;
  const rotated = rot % 2 === 1;
  const rw = rotated ? footD : footW;
  const rd = rotated ? footW : footD;
  const ox = rd + pad;
  const oy = height + pad;
  const model = new IsoModel(rw + rd + pad * 2, (rw + rd) / 2 + height + pad * 2, ox, oy);
  draw(new Builder(model, footW, footD, rot));
  if (outline) model.buf.outline(PAL.ink);
  return { buf: model.buf, ox, oy, w: rw / 16, d: rd / 16 };
}
