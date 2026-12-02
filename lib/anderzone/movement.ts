/** Grid collision and pathfinding shared by players, Dooboos and remote-position checks. */

export type WalkGrid = {
  w: number;
  h: number;
  /** 1 = blocked. Row-major, index = y * w + x. */
  blocked: Uint8Array;
};

export function createWalkGrid(w: number, h: number): WalkGrid {
  return { w, h, blocked: new Uint8Array(w * h) };
}

export function setBlocked(grid: WalkGrid, cx: number, cy: number, blocked = true) {
  if (cx < 0 || cy < 0 || cx >= grid.w || cy >= grid.h) return;
  grid.blocked[cy * grid.w + cx] = blocked ? 1 : 0;
}

export function isBlockedCell(grid: WalkGrid, cx: number, cy: number): boolean {
  if (cx < 0 || cy < 0 || cx >= grid.w || cy >= grid.h) return true;
  return grid.blocked[cy * grid.w + cx] === 1;
}

/** True when a body of half-width r centred on (x, y) touches no blocked cell. */
export function isFree(grid: WalkGrid, x: number, y: number, r: number): boolean {
  const x0 = Math.floor(x - r);
  const x1 = Math.floor(x + r);
  const y0 = Math.floor(y - r);
  const y1 = Math.floor(y + r);
  for (let cy = y0; cy <= y1; cy++) {
    for (let cx = x0; cx <= x1; cx++) {
      if (isBlockedCell(grid, cx, cy)) return false;
    }
  }
  return true;
}

/**
 * Move by (dx, dy), sliding along walls. Each axis is resolved on its own so a
 * diagonal push into a wall still travels along it.
 */
export function moveWithCollision(
  grid: WalkGrid,
  x: number,
  y: number,
  dx: number,
  dy: number,
  r: number
): { x: number; y: number } {
  let nx = x;
  let ny = y;
  // Sub-step so a long frame cannot tunnel through a one-cell wall.
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 0.25));
  const sx = dx / steps;
  const sy = dy / steps;
  for (let i = 0; i < steps; i++) {
    if (sx !== 0 && isFree(grid, nx + sx, ny, r)) nx += sx;
    if (sy !== 0 && isFree(grid, nx, ny + sy, r)) ny += sy;
  }
  return { x: nx, y: ny };
}

export type Cell = { x: number; y: number };

const NEIGHBOURS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

/**
 * A* over walkable cells. Diagonal steps are only taken when both adjacent
 * cells are open, so a path never clips a corner. Returns the cells after the
 * start, ending on the goal, or null when the goal cannot be reached.
 */
export function findPath(
  grid: WalkGrid,
  start: Cell,
  goal: Cell,
  maxVisited = 4000
): Cell[] | null {
  if (isBlockedCell(grid, goal.x, goal.y) || isBlockedCell(grid, start.x, start.y)) return null;
  if (start.x === goal.x && start.y === goal.y) return [];

  const size = grid.w * grid.h;
  const gScore = new Float32Array(size).fill(Infinity);
  const cameFrom = new Int32Array(size).fill(-1);
  const closed = new Uint8Array(size);
  const open: number[] = [];
  const fScore = new Float32Array(size).fill(Infinity);

  const idx = (c: Cell) => c.y * grid.w + c.x;
  const heuristic = (x: number, y: number) => {
    const ax = Math.abs(x - goal.x);
    const ay = Math.abs(y - goal.y);
    return Math.max(ax, ay) + (Math.SQRT2 - 1) * Math.min(ax, ay);
  };

  const startIdx = idx(start);
  const goalIdx = idx(goal);
  gScore[startIdx] = 0;
  fScore[startIdx] = heuristic(start.x, start.y);
  open.push(startIdx);

  let visited = 0;
  while (open.length > 0) {
    let best = 0;
    for (let i = 1; i < open.length; i++) {
      if (fScore[open[i]] < fScore[open[best]]) best = i;
    }
    const current = open[best];
    open[best] = open[open.length - 1];
    open.pop();
    if (current === goalIdx) {
      const path: Cell[] = [];
      let at = current;
      while (at !== startIdx) {
        path.push({ x: at % grid.w, y: Math.floor(at / grid.w) });
        at = cameFrom[at];
      }
      return path.reverse();
    }
    if (closed[current]) continue;
    closed[current] = 1;
    if (++visited > maxVisited) return null;

    const cx = current % grid.w;
    const cy = Math.floor(current / grid.w);
    for (const [dx, dy, cost] of NEIGHBOURS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (isBlockedCell(grid, nx, ny)) continue;
      if (dx !== 0 && dy !== 0 && (isBlockedCell(grid, cx + dx, cy) || isBlockedCell(grid, cx, cy + dy))) {
        continue;
      }
      const next = ny * grid.w + nx;
      if (closed[next]) continue;
      const tentative = gScore[current] + cost;
      if (tentative < gScore[next]) {
        gScore[next] = tentative;
        cameFrom[next] = current;
        fScore[next] = tentative + heuristic(nx, ny);
        open.push(next);
      }
    }
  }
  return null;
}

/** Closest open cell to (cx, cy), searching outward in rings. */
export function nearestWalkable(grid: WalkGrid, cx: number, cy: number, maxRadius = 6): Cell | null {
  if (!isBlockedCell(grid, cx, cy)) return { x: cx, y: cy };
  for (let radius = 1; radius <= maxRadius; radius++) {
    let best: Cell | null = null;
    let bestDist = Infinity;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        if (isBlockedCell(grid, cx + dx, cy + dy)) continue;
        const dist = dx * dx + dy * dy;
        if (dist < bestDist) {
          bestDist = dist;
          best = { x: cx + dx, y: cy + dy };
        }
      }
    }
    if (best) return best;
  }
  return null;
}
