import type { Rot } from "./art/builder";
import { renderGround } from "./art/ground";
import { MODELS, renderModel } from "./art/models";
import { PixelBuf } from "./art/pixel";
import { renderWalls } from "./art/walls";
import { gridToScreen } from "./iso";
import type { RoomDef, RoomObject } from "./rooms/types";

/**
 * Turns a room definition into a flat list of things to draw, in screen
 * pixels, each with a depth. Both the Phaser scene and the Node preview
 * script draw from this list, so what is previewed is what is played.
 *
 * Depth is the grid x + y of a thing's feet, so whatever is nearer the camera
 * draws later. A model wider than one tile cannot have a single depth: a
 * player may be in front of one end and behind the other. Each model is
 * therefore cut into 16px-wide vertical strips, and every strip takes the
 * depth of the frontmost footprint cell on its diagonal.
 */

export const DEPTH_GROUND = -100000;
export const DEPTH_WALLS = -90000;
/** Walkable decor (rugs, pet beds) sits on the floor, under every character. */
export const DEPTH_FLOOR_DECOR = -80000;

export type DrawPiece = {
  /** Cache key of the source image. Pieces cut from one model share it. */
  texture: string;
  buf: PixelBuf;
  /** Source rectangle inside buf. */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** Top-left corner on screen, relative to grid (0, 0). */
  x: number;
  y: number;
  depth: number;
  /** Index of the room object this piece belongs to, or -1 for ground and walls. */
  object: number;
};

const modelCache = new Map<string, ReturnType<typeof renderModel>>();

export function modelSprite(id: string, rot: Rot = 0) {
  const key = `${id}:${rot}`;
  let sprite = modelCache.get(key);
  if (!sprite) {
    sprite = renderModel(id, rot);
    modelCache.set(key, sprite);
  }
  return sprite;
}

export function objectIsWalkable(object: RoomObject): boolean {
  return object.walkable ?? Boolean(MODELS[object.model]?.flat);
}

export function objectPieces(object: RoomObject, index: number): DrawPiece[] {
  if (!MODELS[object.model]) return [];
  const rot = object.rot ?? 0;
  const sprite = modelSprite(object.model, rot);
  const texture = `az-model:${object.model}:${rot}`;
  const origin = gridToScreen(object.x, object.y);
  const left = origin.x - sprite.ox;
  const top = origin.y - sprite.oy;

  if (objectIsWalkable(object)) {
    return [
      {
        texture,
        buf: sprite.buf,
        sx: 0,
        sy: 0,
        sw: sprite.buf.w,
        sh: sprite.buf.h,
        x: left,
        y: top,
        depth: DEPTH_FLOOR_DECOR + object.x + object.y + index * 0.001,
        object: index,
      },
    ];
  }

  const pieces: DrawPiece[] = [];
  const { w, d } = sprite;
  for (let k = -d; k < w; k++) {
    // The strip covers screen x in [16k, 16k + 16) from the back corner, which
    // is the right half of cells with i - j = k and the left half of i - j = k + 1.
    let front = -Infinity;
    for (let j = 0; j < d; j++) {
      for (const i of [k + j, k + 1 + j]) {
        if (i >= 0 && i < w) front = Math.max(front, i + j);
      }
    }
    if (front === -Infinity) continue;
    let sx = sprite.ox + k * 16;
    let sw = 16;
    // The outermost strips also take the padding around the footprint.
    if (k === -d) {
      sw += sx;
      sx = 0;
    }
    if (k === w - 1) sw = sprite.buf.w - sx;
    pieces.push({
      texture,
      buf: sprite.buf,
      sx,
      sy: 0,
      sw,
      sh: sprite.buf.h,
      x: left + sx,
      y: top,
      depth: object.x + object.y + front + 1,
      object: index,
    });
  }
  return pieces;
}

const groundCache = new Map<string, ReturnType<typeof renderGround>>();
const wallCache = new Map<string, ReturnType<typeof renderWalls>>();

export function roomBackdrop(room: RoomDef): DrawPiece[] {
  const groundKey = room.ground.join("/");
  let ground = groundCache.get(groundKey);
  if (!ground) {
    ground = renderGround(room.ground);
    groundCache.set(groundKey, ground);
  }
  const pieces: DrawPiece[] = [
    {
      texture: `az-ground:${room.id}`,
      buf: ground.buf,
      sx: 0,
      sy: 0,
      sw: ground.buf.w,
      sh: ground.buf.h,
      x: -ground.ox,
      y: -ground.oy,
      depth: DEPTH_GROUND,
      object: -1,
    },
  ];
  if (room.walls) {
    const w = room.ground[0].length;
    const d = room.ground.length;
    const wallKey = `${w}x${d}:${JSON.stringify(room.walls)}`;
    let walls = wallCache.get(wallKey);
    if (!walls) {
      walls = renderWalls(w, d, room.walls);
      wallCache.set(wallKey, walls);
    }
    pieces.push({
      texture: `az-walls:${room.id}`,
      buf: walls.buf,
      sx: 0,
      sy: 0,
      sw: walls.buf.w,
      sh: walls.buf.h,
      x: -walls.ox,
      y: -walls.oy,
      depth: DEPTH_WALLS,
      object: -1,
    });
  }
  return pieces;
}

export function roomPieces(room: RoomDef): DrawPiece[] {
  return [...roomBackdrop(room), ...room.objects.flatMap((object, index) => objectPieces(object, index))];
}

/** Flatten a list of pieces into one image. Used for previews and thumbnails. */
export function composePieces(pieces: DrawPiece[], pad = 4): { buf: PixelBuf; ox: number; oy: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const piece of pieces) {
    minX = Math.min(minX, piece.x);
    minY = Math.min(minY, piece.y);
    maxX = Math.max(maxX, piece.x + piece.sw);
    maxY = Math.max(maxY, piece.y + piece.sh);
  }
  const out = new PixelBuf(maxX - minX + pad * 2, maxY - minY + pad * 2);
  const ox = pad - minX;
  const oy = pad - minY;
  for (const piece of [...pieces].sort((a, b) => a.depth - b.depth)) {
    for (let y = 0; y < piece.sh; y++) {
      for (let x = 0; x < piece.sw; x++) {
        const alpha = piece.buf.alphaAt(piece.sx + x, piece.sy + y);
        if (alpha === 0) continue;
        out.set(piece.x + x + ox, piece.y + y + oy, piece.buf.colorAt(piece.sx + x, piece.sy + y), alpha);
      }
    }
  }
  return { buf: out, ox, oy };
}
