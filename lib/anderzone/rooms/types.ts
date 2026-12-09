import type { Rot } from "../art/builder";
import type { WallStyle } from "../art/walls";
import type { Appearance } from "../avatar";
import type { Cell } from "../movement";

/**
 * A room is one self-contained playable map. The world is a graph of rooms
 * joined by portals rather than one continuous map, so new regions can be
 * added as data without touching the engine.
 */
export type RoomObject = {
  model: string;
  x: number;
  y: number;
  rot?: Rot;
  /** Overrides the model's own flat/solid default. */
  walkable?: boolean;
};

export type Portal = {
  id: string;
  /** Stepping onto any of these cells travels through the portal. */
  cells: Cell[];
  /** Target room id. "pod" always means the player's own Home Pod. */
  to: string;
  /** Spawn point id in the target room. */
  spawn: string;
  label: string;
};

export type InteractAction =
  | { type: "dialog"; speaker: string; lines: string[] }
  | { type: "npc"; npcId: string }
  | { type: "adopt"; variety: string }
  /** A Drop Pad Station: opens the player's Drop Pad. */
  | { type: "droppad" };

export type Interactable = {
  id: string;
  /** Point the player must be near, in grid units. */
  x: number;
  y: number;
  radius?: number;
  /** Shown in the prompt, e.g. "Read the bulletin board". */
  prompt: string;
  action: InteractAction;
};

export type NpcDef = {
  id: string;
  name: string;
  x: number;
  y: number;
  front: boolean;
  left: boolean;
  appearance: Appearance;
};

/** A Dooboo on show in a room (the Adoption Center's nests). */
export type DisplayDooboo = {
  variety: string;
  ears: string;
  pattern: string;
  x: number;
  y: number;
};

export type RoomDef = {
  id: string;
  name: string;
  region: string;
  /** Ground tiles, one row of characters per y. See art/ground.ts for the legend. */
  ground: string[];
  objects: RoomObject[];
  portals: Portal[];
  spawns: Record<string, { x: number; y: number }>;
  interactables: Interactable[];
  npcs: NpcDef[];
  displayDooboos?: DisplayDooboo[];
  /** Interior rooms get back walls. */
  walls?: WallStyle;
  /** Shared rooms show other players; private rooms (a Home Pod) do not. */
  shared: boolean;
};

export class GroundPainter {
  private readonly cells: string[][];

  constructor(readonly w: number, readonly h: number, fill: string) {
    this.cells = Array.from({ length: h }, () => Array.from({ length: w }, () => fill));
  }

  /** Fill an inclusive rectangle. */
  rect(x0: number, y0: number, x1: number, y1: number, tile: string) {
    for (let y = Math.max(0, y0); y <= Math.min(this.h - 1, y1); y++) {
      for (let x = Math.max(0, x0); x <= Math.min(this.w - 1, x1); x++) this.cells[y][x] = tile;
    }
    return this;
  }

  set(x: number, y: number, tile: string) {
    return this.rect(x, y, x, y, tile);
  }

  rows(): string[] {
    return this.cells.map((row) => row.join(""));
  }
}
