import { modelFootprint, MODELS } from "../art/models";
import { furnitureById } from "../furniture";
import { createWalkGrid, setBlocked, type WalkGrid } from "../movement";
import { POD_D, POD_DOOR_CELL, POD_DOOR_ROW, POD_SPAWN, POD_W, STATION_FURNITURE_ID, type PodLayout } from "../pod";
import { ADOPTION } from "./adoption";
import { CENTRAL } from "./central";
import { GroundPainter, type RoomDef } from "./types";

export const START_ROOM = "central";
export const POD_ROOM = "pod";

/** A Home Pod room for a given layout. The room is rebuilt whenever the layout changes. */
export function buildPodRoom(layout: PodLayout): RoomDef {
  return {
    id: POD_ROOM,
    name: "Home Pod",
    region: "Home Pod",
    ground: new GroundPainter(POD_W, POD_D, "f").set(POD_DOOR_CELL.x, POD_DOOR_CELL.y, "c").rows(),
    objects: layout.map((item) => ({
      model: item.furnitureId,
      x: item.x,
      y: item.y,
      rot: item.rot,
      walkable: furnitureById(item.furnitureId)?.walkable ?? false,
    })),
    portals: [{ id: "exit", cells: [POD_DOOR_CELL], to: "central", spawn: "pod", label: "Anderzone Central" }],
    spawns: { door: POD_SPAWN },
    // Every station in the pod opens the owner's Drop Pad.
    interactables: layout
      .filter((item) => item.furnitureId === STATION_FURNITURE_ID)
      .map((item) => ({
        id: `station:${item.id}`,
        x: item.x + 0.5,
        y: item.y + 0.5,
        radius: 1.3,
        prompt: "Use the Drop Pad Station",
        action: { type: "droppad" as const },
      })),
    npcs: [],
    walls: {
      color: 0xb8a8f0,
      trim: 0x5a4a9a,
      doorCell: POD_DOOR_ROW,
      doorColor: 0x5fe0a0,
      leftWindows: [6],
      rightWindows: [2, 5],
    },
    shared: false,
  };
}

export function getRoom(id: string, podLayout: PodLayout): RoomDef {
  if (id === POD_ROOM) return buildPodRoom(podLayout);
  if (id === ADOPTION.id) return ADOPTION;
  return CENTRAL;
}

/** Ids of rooms that can be saved as "last room" and rejoined directly. */
export function isKnownRoom(id: string): boolean {
  return id === POD_ROOM || id === ADOPTION.id || id === CENTRAL.id;
}

export function roomSize(room: RoomDef): { w: number; h: number } {
  return { w: room.ground.reduce((max, row) => Math.max(max, row.length), 0), h: room.ground.length };
}

/** Collision grid: void and water tiles plus every solid object's footprint. */
export function roomWalkGrid(room: RoomDef): WalkGrid {
  const { w, h } = roomSize(room);
  const grid = createWalkGrid(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tile = room.ground[y][x] ?? ".";
      if (tile === "." || tile === "w") setBlocked(grid, x, y);
    }
  }
  for (const object of room.objects) {
    const walkable = object.walkable ?? Boolean(MODELS[object.model]?.flat);
    if (walkable) continue;
    const foot = modelFootprint(object.model, object.rot ?? 0);
    for (let y = object.y; y < object.y + foot.d; y++) {
      for (let x = object.x; x < object.x + foot.w; x++) setBlocked(grid, x, y);
    }
  }
  // NPCs stand their ground.
  for (const npc of room.npcs) setBlocked(grid, Math.floor(npc.x), Math.floor(npc.y));
  return grid;
}

export type { RoomDef, Portal, Interactable, NpcDef, RoomObject, DisplayDooboo, InteractAction } from "./types";
