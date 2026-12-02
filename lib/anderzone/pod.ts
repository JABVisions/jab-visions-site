import { furnitureById, type FurnitureDef } from "./furniture";
import { createWalkGrid, setBlocked, type WalkGrid } from "./movement";

/**
 * Home Pod layout rules. A layout is a flat list of placed items; every edit
 * returns a new list or null when the edit is not allowed, so the editor,
 * undo history and save path all share one definition of "valid".
 *
 * The same rules are enforced again in Postgres by anderzone_save_pod_layout.
 */

export const POD_W = 8;
export const POD_D = 8;
export const POD_MAX_ITEMS = 60;

/** The doorway is on the left wall at this row; its mat is the exit. */
export const POD_DOOR_ROW = 3;
export const POD_DOOR_CELL = { x: 0, y: POD_DOOR_ROW };
/** Where the owner appears when entering. */
export const POD_SPAWN = { x: 1.5, y: POD_DOOR_ROW + 0.5 };
/** Cells that must stay clear so the door is always reachable. */
export const POD_RESERVED_CELLS = [
  { x: 0, y: POD_DOOR_ROW },
  { x: 1, y: POD_DOOR_ROW },
];

export type PodRot = 0 | 1 | 2 | 3;

export type PodItem = {
  /** Stable id for this placed piece. */
  id: string;
  furnitureId: string;
  x: number;
  y: number;
  rot: PodRot;
};

export type PodLayout = PodItem[];

export type Footprint = { x: number; y: number; w: number; d: number };

export function footprintOf(item: Pick<PodItem, "x" | "y" | "rot">, def: Pick<FurnitureDef, "w" | "d">): Footprint {
  const turned = item.rot % 2 === 1;
  return { x: item.x, y: item.y, w: turned ? def.d : def.w, d: turned ? def.w : def.d };
}

function overlaps(a: Footprint, b: Footprint): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d;
}

function covers(foot: Footprint, cell: { x: number; y: number }): boolean {
  return cell.x >= foot.x && cell.x < foot.x + foot.w && cell.y >= foot.y && cell.y < foot.y + foot.d;
}

export type PlaceProblem = "unknown" | "bounds" | "overlap" | "reserved" | "limit";

/** Why an item cannot sit where it is, or null when the spot is fine. */
export function placementProblem(layout: PodLayout, item: PodItem): PlaceProblem | null {
  const def = furnitureById(item.furnitureId);
  if (!def) return "unknown";
  if (!Number.isInteger(item.x) || !Number.isInteger(item.y) || ![0, 1, 2, 3].includes(item.rot)) return "bounds";
  const foot = footprintOf(item, def);
  if (foot.x < 0 || foot.y < 0 || foot.x + foot.w > POD_W || foot.y + foot.d > POD_D) return "bounds";
  if (def.layer === "object" && POD_RESERVED_CELLS.some((cell) => covers(foot, cell))) return "reserved";
  for (const other of layout) {
    if (other.id === item.id) continue;
    const otherDef = furnitureById(other.furnitureId);
    if (!otherDef || otherDef.layer !== def.layer) continue;
    if (overlaps(foot, footprintOf(other, otherDef))) return "overlap";
  }
  return null;
}

export function canPlace(layout: PodLayout, item: PodItem): boolean {
  return placementProblem(layout, item) === null;
}

export function newItemId(random: () => number = Math.random): string {
  return Math.floor(random() * 0xffffffff)
    .toString(36)
    .padStart(7, "0");
}

export function addItem(layout: PodLayout, item: PodItem): PodLayout | null {
  if (layout.length >= POD_MAX_ITEMS) return null;
  if (layout.some((other) => other.id === item.id)) return null;
  return canPlace(layout, item) ? [...layout, item] : null;
}

export function moveItem(layout: PodLayout, id: string, x: number, y: number): PodLayout | null {
  const current = layout.find((item) => item.id === id);
  if (!current) return null;
  const moved = { ...current, x, y };
  return canPlace(layout, moved) ? layout.map((item) => (item.id === id ? moved : item)) : null;
}

/**
 * Turn an item a quarter turn. If the turned footprint pokes through a wall
 * it is nudged back inside first, so rotating against a wall still works.
 */
export function rotateItem(layout: PodLayout, id: string): PodLayout | null {
  const current = layout.find((item) => item.id === id);
  const def = current && furnitureById(current.furnitureId);
  if (!current || !def) return null;
  const rot = ((current.rot + 1) % 4) as PodRot;
  const foot = footprintOf({ ...current, rot }, def);
  const turned = {
    ...current,
    rot,
    x: Math.max(0, Math.min(current.x, POD_W - foot.w)),
    y: Math.max(0, Math.min(current.y, POD_D - foot.d)),
  };
  return canPlace(layout, turned) ? layout.map((item) => (item.id === id ? turned : item)) : null;
}

export function removeItem(layout: PodLayout, id: string): PodLayout | null {
  return layout.some((item) => item.id === id) ? layout.filter((item) => item.id !== id) : null;
}

/** Nearest free spot for a piece, searching outward from a preferred cell. */
export function findFreeSpot(
  layout: PodLayout,
  furnitureId: string,
  rot: PodRot,
  near: { x: number; y: number } = { x: Math.floor(POD_W / 2), y: Math.floor(POD_D / 2) },
  id = "__probe__"
): { x: number; y: number } | null {
  let best: { x: number; y: number } | null = null;
  let bestDist = Infinity;
  for (let y = 0; y < POD_D; y++) {
    for (let x = 0; x < POD_W; x++) {
      if (!canPlace(layout, { id, furnitureId, x, y, rot })) continue;
      const dist = (x - near.x) ** 2 + (y - near.y) ** 2;
      if (dist < bestDist) {
        bestDist = dist;
        best = { x, y };
      }
    }
  }
  return best;
}

/**
 * Rebuild a layout from untrusted data (a saved row, another device), keeping
 * only items that are individually valid and do not collide with an earlier
 * one. A corrupt save therefore loads as a smaller valid pod, never a crash.
 */
export function sanitizeLayout(raw: unknown): PodLayout {
  if (!Array.isArray(raw)) return [];
  const layout: PodLayout = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const source = entry as Record<string, unknown>;
    const id = typeof source.id === "string" && source.id.length > 0 && source.id.length <= 24 ? source.id : null;
    const furnitureId = typeof source.furnitureId === "string" ? source.furnitureId : null;
    if (!id || !furnitureId || seen.has(id)) continue;
    if (typeof source.x !== "number" || typeof source.y !== "number" || typeof source.rot !== "number") continue;
    const item: PodItem = { id, furnitureId, x: source.x, y: source.y, rot: source.rot as PodRot };
    if (layout.length >= POD_MAX_ITEMS || !canPlace(layout, item)) continue;
    seen.add(id);
    layout.push(item);
  }
  return layout;
}

/** The furniture piece that works as a Drop Pad Station. */
export const STATION_FURNITURE_ID = "terminal";
const STARTER_STATION = { id: "starter-terminal", x: 3, y: 0 };

export function hasStation(layout: PodLayout): boolean {
  return layout.some((item) => item.furnitureId === STATION_FURNITURE_ID);
}

/** True when removing this piece would leave the pod without a Drop Pad Station. */
export function isLastStation(layout: PodLayout, id: string): boolean {
  const item = layout.find((entry) => entry.id === id);
  if (!item || item.furnitureId !== STATION_FURNITURE_ID) return false;
  return !layout.some((entry) => entry.id !== id && entry.furnitureId === STATION_FURNITURE_ID);
}

/**
 * Every Home Pod has a Drop Pad Station. A layout saved without one gets one
 * back in the nearest free spot to where a new pod has it; a pod with no room
 * at all is left as it is.
 */
export function withStation(layout: PodLayout): PodLayout {
  if (hasStation(layout)) return layout;
  const spot = findFreeSpot(layout, STATION_FURNITURE_ID, 0, STARTER_STATION);
  if (!spot) return layout;
  let id = STARTER_STATION.id;
  while (layout.some((item) => item.id === id)) id = newItemId();
  return addItem(layout, { id, furnitureId: STATION_FURNITURE_ID, x: spot.x, y: spot.y, rot: 0 }) ?? layout;
}

/** What every new Home Pod starts with: a bed, a Drop Pad Station, a lamp and storage. */
export function starterLayout(): PodLayout {
  return [
    { id: "starter-bed", furnitureId: "bed", x: 6, y: 0, rot: 0 },
    { id: STARTER_STATION.id, furnitureId: STATION_FURNITURE_ID, x: STARTER_STATION.x, y: STARTER_STATION.y, rot: 0 },
    { id: "starter-lamp", furnitureId: "glow_lamp", x: 7, y: 3, rot: 0 },
    { id: "starter-storage", furnitureId: "storage", x: 1, y: 0, rot: 0 },
  ];
}

/** Collision grid for a pod: everything on the object layer that is not walkable blocks. */
export function podWalkGrid(layout: PodLayout): WalkGrid {
  const grid = createWalkGrid(POD_W, POD_D);
  for (const item of layout) {
    const def = furnitureById(item.furnitureId);
    if (!def || def.walkable) continue;
    const foot = footprintOf(item, def);
    for (let y = foot.y; y < foot.y + foot.d; y++) {
      for (let x = foot.x; x < foot.x + foot.w; x++) setBlocked(grid, x, y);
    }
  }
  return grid;
}

export function layoutsEqual(a: PodLayout, b: PodLayout): boolean {
  if (a.length !== b.length) return false;
  const byId = new Map(b.map((item) => [item.id, item]));
  return a.every((item) => {
    const other = byId.get(item.id);
    return other && other.furnitureId === item.furnitureId && other.x === item.x && other.y === item.y && other.rot === item.rot;
  });
}

/** Linear undo/redo over immutable snapshots. */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];

  constructor(private present: T, private readonly limit = 100) {}

  get current(): T {
    return this.present;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  push(next: T) {
    this.past.push(this.present);
    if (this.past.length > this.limit) this.past.shift();
    this.present = next;
    this.future = [];
  }

  undo(): T | null {
    const previous = this.past.pop();
    if (previous === undefined) return null;
    this.future.push(this.present);
    this.present = previous;
    return previous;
  }

  redo(): T | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(this.present);
    this.present = next;
    return next;
  }
}
