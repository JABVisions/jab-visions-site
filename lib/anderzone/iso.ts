/**
 * Isometric projection for ANDERZONE.
 *
 * World space is a grid: +x runs down-right on screen, +y runs down-left.
 * One grid unit is one tile, drawn as a 32x16 diamond. Height is 16 screen
 * pixels per unit. Everything that turns grid positions into pixels (or back)
 * goes through this file so the projection lives in one place.
 */

export const TILE_W = 32;
export const TILE_H = 16;
export const HALF_W = TILE_W / 2;
export const HALF_H = TILE_H / 2;
/** Screen pixels per grid unit of height. */
export const Z_PX = 16;

export type Vec2 = { x: number; y: number };

export function gridToScreen(gx: number, gy: number, gz = 0): Vec2 {
  return {
    x: (gx - gy) * HALF_W,
    y: (gx + gy) * HALF_H - gz * Z_PX,
  };
}

/** Inverse of gridToScreen for points on the ground plane. */
export function screenToGrid(sx: number, sy: number): Vec2 {
  return {
    x: sy / TILE_H + sx / TILE_W,
    y: sy / TILE_H - sx / TILE_W,
  };
}

/** Draw order: larger values are nearer the camera. */
export function depthOf(gx: number, gy: number): number {
  return gx + gy;
}

/**
 * Turn a screen-space input vector (right = +x, down = +y) into a unit grid
 * direction. Pressing right walks toward screen-right, right+down walks along
 * the grid's x axis, and so on for all eight directions.
 */
export function inputToGridDir(ix: number, iy: number): Vec2 {
  const gx = ix + iy;
  const gy = iy - ix;
  const len = Math.hypot(gx, gy);
  if (len < 1e-6) return { x: 0, y: 0 };
  return { x: gx / len, y: gy / len };
}

export type Facing = { front: boolean; left: boolean };

/**
 * Anders are drawn in two views (front and back three-quarter) and mirrored,
 * which gives four facings. A purely vertical move keeps the previous
 * left/right so the sprite does not flip while walking straight up or down.
 */
export function facingFromVelocity(vx: number, vy: number, previous: Facing): Facing {
  const screenDx = vx - vy;
  const screenDy = vx + vy;
  const eps = 1e-3;
  return {
    front: Math.abs(screenDy) > eps ? screenDy > 0 : previous.front,
    left: Math.abs(screenDx) > eps ? screenDx < 0 : previous.left,
  };
}

/** Bounding box, in screen pixels, of a w x h tile floor whose origin is grid (0,0). */
export function floorBounds(w: number, h: number) {
  return {
    minX: -h * HALF_W,
    maxX: w * HALF_W,
    minY: 0,
    maxY: (w + h) * HALF_H,
  };
}
