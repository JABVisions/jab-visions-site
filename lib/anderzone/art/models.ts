import { darken, hash2, lighten, mix, type Color } from "./pixel";
import { PAL } from "./palette";
import { glow, makeModel, type Albedo, type Builder, type ModelSprite, type Rot } from "./builder";
import { signText, textWidth } from "./font";

/**
 * Every 3D-looking thing in the world (buildings, street props, furniture) is
 * a model: a list of boxes and blobs drawn by the isometric builder. Defining
 * them as geometry rather than hand-placed pixels means each one can be
 * rotated in quarter turns and still sort correctly against walking players.
 */
export type ModelDef = {
  /** Footprint in tiles at rotation 0. */
  w: number;
  d: number;
  height: number;
  pad?: number;
  /** Flat models lie on the floor and can be walked over. */
  flat?: boolean;
  draw: (b: Builder) => void;
};

// ---------------------------------------------------------------------------
// Face helpers
// ---------------------------------------------------------------------------

function sample(face: Albedo, u: number, v: number): Color | null {
  return typeof face === "number" ? face : face(u, v);
}

/** Stack faces: the last layer that returns a colour wins. */
function layers(...faces: Albedo[]): Albedo {
  return (u, v) => {
    for (let i = faces.length - 1; i >= 0; i--) {
      const color = sample(faces[i], u, v);
      if (color !== null) return color;
    }
    return null;
  };
}

function rectOn(u0: number, v0: number, w: number, h: number, fill: Albedo): Albedo {
  return (u, v) => {
    const fu = Math.floor(u);
    const fv = Math.floor(v);
    if (fu < u0 || fu >= u0 + w || fv < v0 || fv >= v0 + h) return null;
    return sample(fill, fu - u0, fv - v0);
  };
}

function frameOn(u0: number, v0: number, w: number, h: number, color: Color): Albedo {
  return (u, v) => {
    const fu = Math.floor(u);
    const fv = Math.floor(v);
    if (fu < u0 || fu >= u0 + w || fv < v0 || fv >= v0 + h) return null;
    return fu === u0 || fu === u0 + w - 1 || fv === v0 || fv === v0 + h - 1 ? color : null;
  };
}

function windows(
  glass: Color,
  options: { u0: number; v0: number; cols: number; rows: number; w: number; h: number; gapU: number; gapV: number; seed?: number; dark?: Color }
): Albedo {
  const { u0, v0, cols, rows, w, h, gapU, gapV, seed = 0, dark } = options;
  return (u, v) => {
    const fu = Math.floor(u) - u0;
    const fv = Math.floor(v) - v0;
    if (fu < 0 || fv < 0) return null;
    const col = Math.floor(fu / (w + gapU));
    const row = Math.floor(fv / (h + gapV));
    if (col >= cols || row >= rows) return null;
    const iu = fu - col * (w + gapU);
    const iv = fv - row * (h + gapV);
    if (iu >= w || iv >= h) return null;
    if (dark !== undefined && hash2(col, row, seed) < 0.28) return dark;
    return iv === h - 1 ? glow(lighten(glass, 0.35)) : glow(glass);
  };
}

function stripes(a: Color, b: Color, width: number): Albedo {
  return (u) => (Math.floor(Math.floor(u) / width) % 2 === 0 ? a : b);
}

function bands(base: Color, line: Color, every: number, offset = 0): Albedo {
  return (_u, v) => ((Math.floor(v) + offset) % every === 0 ? line : base);
}

function centredText(text: string, color: Color, faceWidth: number, baseline: number): Albedo {
  return signText(text, color, Math.floor((faceWidth - textWidth(text)) / 2), baseline);
}

/** A door with a small window, sitting on the base of a wall face. */
function door(u0: number, w: number, h: number, color: Color): Albedo {
  return layers(
    rectOn(u0, 0, w, h, color),
    frameOn(u0, 0, w, h, darken(color, 0.35)),
    rectOn(u0 + 2, h - 8, w - 4, 5, glow(0xbfeaff)),
    rectOn(u0 + w - 3, Math.floor(h / 2) - 1, 1, 2, PAL.yellow)
  );
}

// ---------------------------------------------------------------------------
// Street props
// ---------------------------------------------------------------------------

function tree(foliage: Color, seed: number): ModelDef {
  return {
    w: 1,
    d: 1,
    height: 42,
    pad: 10,
    draw(b) {
      b.box(6, 6, 0, 4, 4, 13, 0x8a5a44);
      b.blob(8, 8, 23, 11, 9, foliage, { speckle: 0.14, seed });
      b.blob(5, 10, 30, 8, 7, lighten(foliage, 0.08), { speckle: 0.14, seed: seed + 1, depthBias: 4 });
      b.blob(11, 6, 32, 7, 6, lighten(foliage, 0.04), { speckle: 0.14, seed: seed + 2, depthBias: 2 });
    },
  };
}

function lamp(color: Color): ModelDef {
  return {
    w: 1,
    d: 1,
    height: 36,
    pad: 4,
    draw(b) {
      b.box(5, 5, 0, 6, 6, 2, PAL.metalDark);
      b.box(7, 7, 2, 2, 2, 24, 0x2a2158);
      b.box(4, 4, 26, 8, 8, 1, 0x2a2158);
      b.box(5, 5, 27, 6, 6, 5, glow(color));
      b.box(4, 4, 32, 8, 8, 1, 0x2a2158);
    },
  };
}

function gate(label: string, color: Color): ModelDef {
  const field: Albedo = (u, v) => {
    const fu = Math.floor(u);
    const fv = Math.floor(v);
    const n = hash2(fu, fv, label.length * 13);
    if (n < 0.42) return null;
    if (n > 0.93) return glow(lighten(color, 0.4));
    return glow(mix(PAL.void, color, 0.25 + ((fv + fu) % 5) * 0.06));
  };
  return {
    w: 2,
    d: 1,
    height: 44,
    pad: 3,
    draw(b) {
      b.box(0, 4, 0, 5, 8, 30, PAL.metalDark);
      b.box(27, 4, 0, 5, 8, 30, PAL.metalDark);
      b.box(5, 7, 0, 22, 1, 30, { all: field });
      b.box(0, 3, 30, 32, 10, 9, {
        all: 0x2a2158,
        py: layers(0x2a2158, frameOn(0, 0, 32, 9, glow(color)), centredText(label, glow(color), 32, 2)),
        top: layers(0x2a2158, frameOn(0, 0, 32, 10, glow(color))),
      });
      b.box(14, 6, 39, 4, 4, 3, glow(color));
    },
  };
}

function tower(height: number, body: Color, glass: Color, seed: number): ModelDef {
  const rows = Math.floor((height - 14) / 9);
  const face = layers(
    body,
    bands(body, darken(body, 0.2), 9, 3),
    windows(glass, { u0: 4, v0: 8, cols: 5, rows, w: 5, h: 5, gapU: 3, gapV: 4, seed, dark: darken(body, 0.35) })
  );
  return {
    w: 3,
    d: 3,
    height: height + 22,
    pad: 3,
    draw(b) {
      b.box(0, 0, 0, 48, 48, height, { all: face, top: darken(body, 0.1) });
      b.box(-1, -1, height, 50, 50, 2, { all: glow(glass), top: darken(body, 0.25) });
      b.box(16, 16, height + 2, 16, 16, 6, darken(body, 0.15));
      b.box(23, 23, height + 8, 2, 2, 10, PAL.metalDark);
      b.box(22, 22, height + 18, 4, 4, 3, glow(PAL.pink));
    },
  };
}

const PROPS: Record<string, ModelDef> = {
  tree: tree(0x2fbf9a, 1),
  tree_pink: tree(0xff8fcf, 5),
  lamp_cyan: lamp(PAL.cyan),
  lamp_pink: lamp(PAL.pink),

  bench: {
    w: 2,
    d: 1,
    height: 14,
    draw(b) {
      b.box(2, 5, 0, 2, 7, 5, PAL.metalDark);
      b.box(28, 5, 0, 2, 7, 5, PAL.metalDark);
      b.box(1, 4, 5, 30, 9, 2, PAL.wood);
      b.box(1, 3, 7, 30, 2, 6, { all: bands(PAL.wood, PAL.woodDark, 3) });
    },
  },

  planter: {
    w: 1,
    d: 1,
    height: 16,
    pad: 3,
    draw(b) {
      b.box(2, 2, 0, 12, 12, 6, { all: PAL.stoneDark, top: 0x4a3a2e });
      b.blob(5, 6, 9, 3.5, 3, PAL.pink);
      b.blob(10, 10, 10, 3.5, 3, PAL.yellow, { depthBias: 2 });
      b.blob(10, 5, 9, 3, 3, PAL.white);
      b.blob(6, 11, 9, 3, 2.5, PAL.cyan, { depthBias: 3 });
    },
  },

  crate: {
    w: 1,
    d: 1,
    height: 12,
    draw(b) {
      const face = layers(PAL.wood, frameOn(0, 0, 12, 10, PAL.woodDark), bands(PAL.wood, PAL.woodDark, 5, 2));
      b.box(2, 2, 0, 12, 12, 10, { all: face, top: layers(PAL.wood, frameOn(0, 0, 12, 12, PAL.woodDark)) });
    },
  },

  vending: {
    w: 1,
    d: 1,
    height: 30,
    draw(b) {
      const front = layers(
        PAL.red,
        rectOn(2, 9, 8, 15, glow(0xbfeaff)),
        rectOn(3, 18, 2, 4, glow(PAL.pink)),
        rectOn(6, 18, 2, 4, glow(PAL.signal)),
        rectOn(3, 12, 2, 4, glow(PAL.cyan)),
        rectOn(6, 12, 2, 4, glow(PAL.orange)),
        rectOn(2, 2, 8, 4, PAL.ink)
      );
      b.box(2, 3, 0, 12, 10, 27, { all: PAL.red, py: front, top: darken(PAL.red, 0.2) });
    },
  },

  signpost: {
    w: 1,
    d: 1,
    height: 24,
    draw(b) {
      b.box(7, 7, 0, 2, 2, 13, PAL.woodDark);
      const face = layers(PAL.cream, frameOn(0, 0, 14, 9, PAL.woodDark), rectOn(3, 5, 8, 1, PAL.ink), rectOn(3, 3, 6, 1, PAL.ink));
      b.box(1, 7, 12, 14, 2, 9, { all: PAL.wood, py: face, ny: face });
    },
  },

  bulletin: {
    w: 2,
    d: 1,
    height: 32,
    draw(b) {
      b.box(2, 7, 0, 2, 2, 26, PAL.woodDark);
      b.box(28, 7, 0, 2, 2, 26, PAL.woodDark);
      const cork = layers(
        0xd9a066,
        frameOn(0, 0, 30, 18, PAL.woodDark),
        rectOn(3, 9, 6, 6, PAL.pink),
        rectOn(11, 10, 7, 5, PAL.cream),
        rectOn(20, 8, 6, 7, PAL.cyan),
        rectOn(4, 3, 7, 4, PAL.signal),
        rectOn(13, 3, 5, 5, PAL.white),
        rectOn(20, 3, 6, 3, PAL.orange),
        rectOn(5, 14, 1, 1, PAL.red),
        rectOn(14, 14, 1, 1, PAL.red),
        rectOn(22, 14, 1, 1, PAL.red)
      );
      b.box(1, 7, 9, 30, 2, 18, { all: PAL.wood, py: cork });
      b.box(0, 6, 27, 32, 4, 2, glow(PAL.signal));
    },
  },

  /** The Signal Beacon at the heart of Anderzone Central. */
  beacon: {
    w: 3,
    d: 3,
    height: 84,
    pad: 4,
    draw(b) {
      const basin: Albedo = (u, v) => {
        const fu = Math.floor(u);
        const fv = Math.floor(v);
        if (fu < 3 || fv < 3 || fu > 40 || fv > 40) return PAL.stone;
        if (fu === 3 || fv === 3) return 0xbfe6ff;
        return (fu + fv * 3) % 11 < 2 && hash2(fu >> 2, fv >> 1, 4) < 0.6 ? glow(0x8fc0ff) : glow(PAL.water);
      };
      b.box(2, 2, 0, 44, 44, 5, { all: PAL.stoneDark, top: basin });
      b.box(15, 15, 5, 18, 18, 7, PAL.stone);
      const column = layers(0x2a2158, rectOn(3, 0, 2, 40, glow(PAL.signal)), bands(0x2a2158, 0x40358a, 8, 4), rectOn(3, 0, 2, 40, glow(PAL.signal)));
      b.box(20, 20, 12, 8, 8, 40, { all: column, top: 0x40358a });
      b.box(16, 16, 26, 16, 16, 2, glow(PAL.cyan));
      b.box(17, 17, 40, 14, 14, 2, glow(PAL.pink));
      b.box(23, 23, 52, 2, 2, 8, PAL.metal);
      b.blob(24, 24, 67, 8, 8, PAL.signal, { depthBias: 4 });
      b.blob(22, 26, 70, 3, 3, PAL.white, { depthBias: 8 });
    },
  },

  /** Pod Transit station: step onto the pad in front to ride home. */
  pod_station: {
    w: 3,
    d: 2,
    height: 46,
    pad: 3,
    draw(b) {
      const field: Albedo = (u, v) => {
        const fu = Math.floor(u);
        const fv = Math.floor(v);
        if (hash2(fu, fv, 9) < 0.3) return null;
        return glow(mix(PAL.mint, PAL.cyan, ((fv * 3 + fu) % 9) / 9));
      };
      b.box(0, 0, 0, 48, 32, 3, { all: PAL.metalDark, top: layers(PAL.metal, frameOn(0, 0, 48, 32, glow(PAL.mint))) });
      b.box(3, 10, 3, 5, 8, 30, 0x2a2158);
      b.box(40, 10, 3, 5, 8, 30, 0x2a2158);
      b.box(8, 13, 3, 32, 1, 30, { all: field });
      b.box(2, 9, 33, 44, 10, 9, {
        all: 0x2a2158,
        py: layers(0x2a2158, frameOn(0, 0, 44, 9, glow(PAL.mint)), centredText("HOME PODS", glow(PAL.mint), 44, 2)),
        top: layers(0x2a2158, frameOn(0, 0, 44, 10, glow(PAL.mint))),
      });
    },
  },

  adoption_center: {
    w: 6,
    d: 5,
    height: 76,
    pad: 4,
    draw(b) {
      const wall = PAL.cream;
      const front = layers(
        wall,
        rectOn(0, 0, 96, 3, 0xe8b8d6),
        windows(0x9fdcff, { u0: 8, v0: 12, cols: 2, rows: 1, w: 14, h: 14, gapU: 46, gapV: 0 }),
        frameOn(7, 11, 16, 16, 0xe07ab8),
        frameOn(67, 11, 16, 16, 0xe07ab8),
        door(38, 20, 26, PAL.pink)
      );
      const side = layers(
        wall,
        rectOn(0, 0, 80, 3, 0xe8b8d6),
        windows(0x9fdcff, { u0: 10, v0: 12, cols: 3, rows: 1, w: 14, h: 14, gapU: 9, gapV: 0 })
      );
      b.box(0, 0, 0, 96, 80, 40, { all: wall, py: front, px: side, nx: side });
      b.box(-2, -2, 40, 100, 84, 5, { all: PAL.pink, top: lighten(PAL.pink, 0.1) });
      b.box(18, 80, 28, 60, 3, 11, {
        all: 0xe07ab8,
        py: layers(PAL.pink, frameOn(0, 0, 60, 11, PAL.white), centredText("DOOBOOS", PAL.white, 60, 3)),
      });
      // A Dooboo statue on the roof.
      b.blob(48, 40, 56, 13, 11, 0xff8fd0, { speckle: 0.1, seed: 3 });
      b.blob(38, 44, 68, 5, 7, 0xff8fd0, { depthBias: 2 });
      b.blob(56, 34, 68, 5, 7, 0xff8fd0, { depthBias: 2 });
      b.stamp(48, 44, 52, ["ww...ww", "wk...wk", ".......", "...p..."], { w: PAL.white, k: PAL.ink, p: 0xb0306a }, 20);
    },
  },

  arcade: {
    w: 5,
    d: 4,
    height: 66,
    pad: 4,
    draw(b) {
      const wall = 0x3b2f73;
      const front = layers(
        wall,
        stripes(0x3b2f73, 0x46388a, 4),
        rectOn(0, 0, 80, 2, PAL.ink),
        rectOn(8, 26, 64, 13, PAL.ink),
        frameOn(8, 26, 64, 13, glow(PAL.cyan)),
        centredText("ARCADE", glow(PAL.cyan), 80, 30),
        door(30, 20, 22, 0x1e1746),
        rectOn(6, 6, 16, 12, glow(PAL.pink)),
        rectOn(58, 6, 16, 12, glow(PAL.signal)),
        frameOn(6, 6, 16, 12, PAL.ink),
        frameOn(58, 6, 16, 12, PAL.ink)
      );
      const side = layers(
        wall,
        stripes(0x3b2f73, 0x46388a, 4),
        rectOn(0, 0, 64, 2, PAL.ink),
        windows(PAL.pink, { u0: 8, v0: 10, cols: 3, rows: 2, w: 10, h: 8, gapU: 9, gapV: 6, seed: 2, dark: 0x1e1746 })
      );
      b.box(0, 0, 0, 80, 64, 44, { all: wall, py: front, px: side, nx: side });
      b.box(-2, -2, 44, 84, 68, 3, { all: glow(PAL.pink), top: 0x2a2158 });
      b.box(24, 20, 47, 32, 24, 8, { all: 0x2a2158, py: layers(0x2a2158, rectOn(4, 2, 24, 4, glow(PAL.signal))) });
      b.blob(40, 32, 60, 5, 5, PAL.cyan);
    },
  },

  shop: {
    w: 4,
    d: 4,
    height: 56,
    pad: 6,
    draw(b) {
      const wall = 0x9fe8d0;
      const front = layers(
        wall,
        rectOn(0, 0, 64, 3, 0x5fb89c),
        rectOn(6, 6, 22, 14, glow(0xbfeaff)),
        frameOn(6, 6, 22, 14, PAL.white),
        rectOn(9, 6, 4, 5, PAL.pink),
        rectOn(15, 6, 4, 7, PAL.signal),
        rectOn(21, 6, 4, 4, PAL.orange),
        door(38, 18, 22, 0x2f8f7a),
        centredText("SHOP", PAL.ink, 64, 30)
      );
      const side = layers(wall, rectOn(0, 0, 64, 3, 0x5fb89c), windows(0xbfeaff, { u0: 10, v0: 10, cols: 2, rows: 1, w: 16, h: 12, gapU: 12, gapV: 0 }));
      b.box(0, 0, 0, 64, 64, 38, { all: wall, py: front, px: side, nx: side });
      b.box(-1, -1, 38, 66, 66, 4, { all: 0x2f8f7a, top: 0x5fb89c });
      const awning = stripes(PAL.red, PAL.white, 4);
      b.box(2, 64, 23, 60, 7, 3, { all: awning, top: awning });
      b.box(24, 24, 42, 16, 16, 8, { all: PAL.cream, py: layers(PAL.cream, rectOn(5, 2, 6, 4, PAL.pink)) });
    },
  },

  tower_a: tower(92, 0x4a3a9a, PAL.cyan, 1),
  tower_b: tower(120, 0x5a2f8a, PAL.pink, 2),
  tower_c: tower(70, 0x2f4a9a, PAL.signal, 3),

  gate_paradise: gate("BEACH", 0xffc23a),
  gate_woods: gate("WOODS", 0x5dff9a),
  gate_grid: gate("GRID", PAL.cyan),
  gate_underground: gate("UNDER", PAL.pink),
  gate_null: gate("NULL", 0xb0a0ff),

  // Adoption Center interior.
  counter: {
    w: 2,
    d: 1,
    height: 16,
    draw(b) {
      const face = layers(0xe07ab8, rectOn(0, 0, 32, 2, 0xb0508a), rectOn(12, 5, 8, 6, PAL.white), rectOn(14, 7, 4, 2, PAL.pink));
      b.box(0, 3, 0, 32, 10, 12, { all: 0xe07ab8, py: face, top: PAL.cream });
      b.box(22, 5, 12, 5, 5, 3, glow(PAL.signal));
    },
  },
  nest: {
    w: 1,
    d: 1,
    height: 6,
    flat: true,
    draw(b) {
      b.box(1, 1, 0, 14, 14, 3, 0x8a6ad8);
      b.box(3, 3, 2, 10, 10, 2, PAL.cream);
    },
  },
  toy_ball: {
    w: 1,
    d: 1,
    height: 10,
    flat: true,
    draw(b) {
      b.blob(8, 8, 4, 4, 4, PAL.red);
      b.blob(7, 9, 5, 1.5, 1.5, PAL.white, { depthBias: 4 });
    },
  },
};

// ---------------------------------------------------------------------------
// Home Pod furniture
// ---------------------------------------------------------------------------

const screenFace = (w: number, h: number, a: Color, b: Color): Albedo =>
  layers(PAL.ink, rectOn(1, 1, w - 2, h - 2, (u, v) => glow(v % 3 === 0 ? b : a)));

const FURNITURE: Record<string, ModelDef> = {
  bed: {
    w: 1,
    d: 2,
    height: 18,
    draw(b) {
      b.box(0, 0, 0, 16, 32, 5, PAL.wood);
      b.box(0, 0, 5, 16, 2, 10, PAL.woodDark);
      b.box(1, 2, 5, 14, 29, 3, PAL.white);
      b.box(3, 3, 8, 10, 6, 2, 0xdfe8ff);
      b.box(1, 12, 5, 14, 19, 4, { all: 0x8a6ad8, top: layers(0x8a6ad8, rectOn(0, 0, 14, 2, 0xb49cf0)) });
    },
  },
  terminal: {
    w: 1,
    d: 1,
    height: 22,
    draw(b) {
      b.box(1, 3, 0, 14, 11, 9, { all: PAL.metal, py: layers(PAL.metal, rectOn(1, 1, 12, 6, PAL.metalDark)), top: lighten(PAL.metal, 0.1) });
      b.box(3, 4, 9, 10, 2, 10, { all: PAL.ink, py: screenFace(10, 10, PAL.cyan, 0x1a6f9a) });
      b.box(4, 9, 9, 8, 3, 1, 0xd0d6f0);
    },
  },
  glow_lamp: {
    w: 1,
    d: 1,
    height: 26,
    pad: 3,
    draw(b) {
      b.box(5, 5, 0, 6, 6, 1, PAL.metalDark);
      b.box(7, 7, 1, 2, 2, 14, PAL.metal);
      b.blob(8, 8, 19, 5.5, 4.5, PAL.yellow);
      b.blob(7, 9, 20, 2, 1.5, PAL.white, { depthBias: 3 });
    },
  },
  storage: {
    w: 1,
    d: 1,
    height: 20,
    draw(b) {
      const drawers = layers(0x5a7ad0, bands(0x5a7ad0, 0x3a549a, 5), rectOn(5, 2, 2, 1, PAL.white), rectOn(5, 7, 2, 1, PAL.white), rectOn(5, 12, 2, 1, PAL.white));
      b.box(2, 3, 0, 12, 10, 16, { all: 0x5a7ad0, py: drawers, top: 0x7a98e8 });
    },
  },
  couch: {
    w: 2,
    d: 1,
    height: 16,
    draw(b) {
      const colour = 0xff7ab8;
      b.box(0, 3, 0, 32, 11, 6, { all: colour, top: layers(colour, rectOn(15, 0, 2, 11, darken(colour, 0.15))) });
      b.box(0, 2, 6, 32, 3, 7, colour);
      b.box(0, 5, 6, 3, 9, 3, darken(colour, 0.08));
      b.box(29, 5, 6, 3, 9, 3, darken(colour, 0.08));
    },
  },
  armchair: {
    w: 1,
    d: 1,
    height: 16,
    draw(b) {
      const colour = 0x4fc8e8;
      b.box(1, 3, 0, 14, 11, 6, colour);
      b.box(1, 2, 6, 14, 3, 7, colour);
      b.box(1, 5, 6, 3, 9, 3, darken(colour, 0.08));
      b.box(12, 5, 6, 3, 9, 3, darken(colour, 0.08));
    },
  },
  coffee_table: {
    w: 1,
    d: 1,
    height: 10,
    draw(b) {
      b.box(3, 3, 0, 2, 2, 6, PAL.woodDark);
      b.box(11, 3, 0, 2, 2, 6, PAL.woodDark);
      b.box(3, 11, 0, 2, 2, 6, PAL.woodDark);
      b.box(11, 11, 0, 2, 2, 6, PAL.woodDark);
      b.box(2, 2, 6, 12, 12, 2, { all: PAL.wood, top: layers(PAL.wood, rectOn(4, 4, 3, 3, PAL.cyan), rectOn(7, 6, 2, 2, PAL.white)) });
    },
  },
  plant: {
    w: 1,
    d: 1,
    height: 26,
    pad: 4,
    draw(b) {
      b.box(5, 5, 0, 6, 6, 6, { all: 0xd9744a, top: 0x4a3a2e });
      b.blob(8, 8, 12, 6, 5, 0x3fc98a, { speckle: 0.12, seed: 8 });
      b.blob(6, 9, 17, 4.5, 4, 0x5fe0a0, { depthBias: 3 });
      b.blob(10, 7, 19, 4, 4, 0x3fc98a, { depthBias: 2 });
    },
  },
  bookshelf: {
    w: 2,
    d: 1,
    height: 30,
    draw(b) {
      const books: Albedo = (u, v) => {
        const fu = Math.floor(u);
        const fv = Math.floor(v);
        if (fu < 1 || fu > 30 || fv < 1) return PAL.woodDark;
        const shelf = Math.floor((fv - 1) / 8);
        const inShelf = (fv - 1) % 8;
        if (inShelf === 7) return PAL.woodDark;
        const book = Math.floor(fu / 2);
        const tall = 4 + Math.floor(hash2(book, shelf, 6) * 3);
        if (inShelf >= tall) return darken(PAL.woodDark, 0.35);
        const colours = [PAL.pink, PAL.cyan, PAL.signal, PAL.orange, PAL.white, 0xa884ff, PAL.mint, PAL.red];
        return colours[Math.floor(hash2(book, shelf, 2) * colours.length)];
      };
      b.box(0, 5, 0, 32, 8, 26, { all: PAL.woodDark, py: books, top: PAL.wood });
    },
  },
  rug: {
    w: 2,
    d: 2,
    height: 3,
    flat: true,
    draw(b) {
      const top: Albedo = (u, v) => {
        const ring = Math.min(Math.floor(u), Math.floor(v), 29 - Math.floor(u), 29 - Math.floor(v));
        if (ring < 2) return PAL.pink;
        if (ring < 3) return PAL.cream;
        if (ring < 6) return 0x7a5ad8;
        if (ring < 7) return PAL.cream;
        return (Math.floor(u) + Math.floor(v)) % 6 < 3 ? 0x9a7af0 : 0x8a6ae0;
      };
      b.box(1, 1, 0, 30, 30, 1, { all: 0x7a5ad8, top });
    },
  },
  arcade_cabinet: {
    w: 1,
    d: 1,
    height: 30,
    draw(b) {
      const front = layers(
        0x6a3fd0,
        rectOn(1, 11, 8, 9, PAL.ink),
        rectOn(2, 12, 6, 7, (u, v) => glow((u + v) % 4 < 2 ? PAL.signal : PAL.pink)),
        rectOn(1, 2, 8, 5, 0x4a2aa0),
        rectOn(3, 4, 1, 1, PAL.yellow)
      );
      b.box(3, 3, 0, 10, 10, 22, { all: 0x6a3fd0, py: front });
      b.box(3, 12, 8, 10, 2, 2, { all: 0x4a2aa0, top: layers(0x4a2aa0, rectOn(2, 0, 2, 1, PAL.red), rectOn(6, 0, 2, 1, PAL.cyan)) });
      b.box(3, 3, 22, 10, 10, 4, { all: glow(PAL.pink), top: 0x4a2aa0 });
    },
  },
  holo_globe: {
    w: 1,
    d: 1,
    height: 26,
    pad: 3,
    draw(b) {
      b.box(4, 4, 0, 8, 8, 3, PAL.metalDark);
      b.box(6, 6, 3, 4, 4, 1, glow(PAL.cyan));
      b.blob(8, 8, 14, 6.5, 6.5, PAL.cyan, { speckle: 0.3, seed: 12 });
      b.box(2, 7, 13, 12, 2, 1, glow(PAL.white));
    },
  },
  tv_stand: {
    w: 2,
    d: 1,
    height: 26,
    draw(b) {
      b.box(2, 5, 0, 28, 8, 7, { all: PAL.metalDark, py: layers(PAL.metalDark, rectOn(2, 2, 10, 3, PAL.ink), rectOn(16, 2, 10, 3, PAL.ink)) });
      const picture: Albedo = (u, v) => {
        if (v < 4) return glow(0x2fae7c);
        if (v < 5) return glow(0x7dffb0);
        const sun = Math.hypot(u - 17, v - 9);
        if (sun < 2.5) return glow(PAL.yellow);
        return glow(v > 9 ? 0xff8fcf : 0xffb86a);
      };
      b.box(3, 7, 8, 26, 2, 15, { all: PAL.ink, py: layers(PAL.ink, rectOn(1, 1, 24, 13, picture)) });
    },
  },
  speaker: {
    w: 1,
    d: 1,
    height: 22,
    draw(b) {
      const cone = (cu: number, cv: number, r: number): Albedo => (u, v) => {
        const dist = Math.hypot(Math.floor(u) + 0.5 - cu, Math.floor(v) + 0.5 - cv);
        if (dist > r) return null;
        return dist > r - 1 ? 0x9aa2d0 : dist < 1 ? PAL.pink : 0x3a3f66;
      };
      b.box(4, 4, 0, 8, 8, 19, { all: 0x2a2158, py: layers(0x2a2158, cone(4, 6, 3), cone(4, 14, 2)), top: 0x40358a });
    },
  },
  dooboo_bed: {
    w: 1,
    d: 1,
    height: 6,
    flat: true,
    draw(b) {
      b.box(1, 1, 0, 14, 14, 3, PAL.pink);
      b.box(3, 3, 2, 10, 10, 2, { all: PAL.cream, top: layers(PAL.cream, rectOn(4, 4, 2, 2, 0xffc9e6)) });
    },
  },
  dooboo_bowl: {
    w: 1,
    d: 1,
    height: 5,
    flat: true,
    draw(b) {
      b.box(4, 4, 0, 8, 8, 3, { all: PAL.cyan, top: (u, v) => (u < 1 || v < 1 || u >= 7 || v >= 7 ? PAL.cyan : hash2(u, v, 3) < 0.4 ? 0xc9743a : PAL.orange) });
    },
  },
  dooboo_toybox: {
    w: 1,
    d: 1,
    height: 16,
    draw(b) {
      const face = layers(PAL.yellow, frameOn(0, 0, 12, 8, PAL.orange), rectOn(4, 3, 4, 3, PAL.white), rectOn(5, 4, 2, 1, PAL.pink));
      b.box(2, 3, 0, 12, 10, 8, { all: face, top: 0x6a4a2e });
      b.blob(6, 7, 10, 3, 3, PAL.red, { depthBias: 2 });
      b.box(9, 8, 8, 4, 4, 4, PAL.cyan);
    },
  },
  dooboo_tower: {
    w: 1,
    d: 1,
    height: 30,
    draw(b) {
      b.box(2, 2, 0, 12, 12, 2, 0x8a6ad8);
      b.box(6, 6, 2, 4, 4, 22, { all: bands(PAL.sand, 0xc9a86a, 2) });
      b.box(2, 2, 12, 12, 12, 2, PAL.mint);
      b.box(3, 3, 24, 10, 10, 2, PAL.pink);
      b.box(13, 8, 9, 1, 1, 3, PAL.white);
      b.blob(13.5, 8.5, 8, 1.5, 1.5, PAL.signal, { depthBias: 2 });
    },
  },
};

export const MODELS: Record<string, ModelDef> = { ...PROPS, ...FURNITURE };

export function modelFootprint(id: string, rot: Rot = 0): { w: number; d: number } {
  const def = MODELS[id];
  if (!def) return { w: 1, d: 1 };
  return rot % 2 === 1 ? { w: def.d, d: def.w } : { w: def.w, d: def.d };
}

export function renderModel(id: string, rot: Rot = 0): ModelSprite {
  const def = MODELS[id];
  if (!def) throw new Error(`Unknown ANDERZONE model: ${id}`);
  return makeModel({ w: def.w, d: def.d, height: def.height, rot, pad: def.pad }, def.draw);
}
