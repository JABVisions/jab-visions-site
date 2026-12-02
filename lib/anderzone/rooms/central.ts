import type { Appearance } from "../avatar";
import { GroundPainter, type Interactable, type RoomDef, type RoomObject } from "./types";

/**
 * Anderzone Central: the hub plaza. The Signal Beacon stands in the middle,
 * Transit Row lines the back edge with gates to the five outer regions, Pod
 * Transit is to the west and the Dooboo Adoption Center to the east.
 */

const ground = new GroundPainter(30, 30, "g")
  .rect(25, 26, 29, 29, "G")
  .rect(0, 27, 6, 29, "G")
  .rect(5, 6, 24, 25, "p")
  .rect(5, 3, 24, 5, "r")
  .rect(11, 11, 17, 17, "P")
  .rect(14, 6, 14, 10, "n")
  .rect(14, 18, 14, 25, "n")
  .rect(5, 14, 10, 14, "n")
  .rect(18, 14, 24, 14, "n")
  .rect(6, 13, 8, 13, "t")
  .rect(25, 20, 29, 25, "s")
  .rect(26, 21, 28, 24, "w")
  .set(3, 24, "x");

type Region = { model: string; x: number; name: string; tease: string };

const REGIONS: Region[] = [
  { model: "gate_paradise", x: 6, name: "Pixel Paradise", tease: "You can almost hear waves through the static." },
  { model: "gate_woods", x: 10, name: "Whisper Woods", tease: "Something on the other side is whispering your name. Probably the wind." },
  { model: "gate_grid", x: 14, name: "The Outer Grid", tease: "The gate hums at a frequency that makes your antenna tingle." },
  { model: "gate_underground", x: 18, name: "The Underground", tease: "A bassline leaks through. The party has started without you." },
  { model: "gate_null", x: 22, name: "The Null Zone", tease: "This gate is not on any transit map. It is here anyway." },
];

const objects: RoomObject[] = [
  { model: "tower_b", x: 0, y: 0 },
  { model: "tower_a", x: 8, y: 0 },
  { model: "tower_c", x: 16, y: 0 },
  { model: "tower_a", x: 24, y: 0 },
  { model: "tower_c", x: 0, y: 8 },
  { model: "tower_a", x: 0, y: 16 },
  { model: "tower_b", x: 0, y: 25 },

  ...REGIONS.map((region): RoomObject => ({ model: region.model, x: region.x, y: 3 })),

  { model: "beacon", x: 13, y: 13 },
  { model: "pod_station", x: 6, y: 11 },
  { model: "adoption_center", x: 19, y: 8 },
  { model: "arcade", x: 6, y: 17 },
  { model: "shop", x: 19, y: 17 },
  { model: "bulletin", x: 16, y: 21 },

  { model: "lamp_cyan", x: 11, y: 10 },
  { model: "lamp_pink", x: 17, y: 10 },
  { model: "lamp_pink", x: 11, y: 18 },
  { model: "lamp_cyan", x: 17, y: 18 },
  { model: "lamp_cyan", x: 12, y: 25 },
  { model: "lamp_pink", x: 16, y: 25 },

  { model: "bench", x: 11, y: 19 },
  { model: "bench", x: 16, y: 19 },
  { model: "bench", x: 9, y: 7 },
  { model: "planter", x: 5, y: 13 },
  { model: "planter", x: 9, y: 13 },
  { model: "planter", x: 20, y: 13 },
  { model: "planter", x: 23, y: 13 },
  { model: "planter", x: 18, y: 21 },
  { model: "vending", x: 11, y: 17 },
  { model: "crate", x: 23, y: 19 },
  { model: "crate", x: 23, y: 20 },
  { model: "signpost", x: 12, y: 5 },

  { model: "tree", x: 3, y: 6 },
  { model: "tree_pink", x: 4, y: 12 },
  { model: "tree", x: 3, y: 15 },
  { model: "tree", x: 4, y: 20 },
  { model: "tree_pink", x: 3, y: 22 },
  { model: "tree", x: 5, y: 27 },
  { model: "tree_pink", x: 10, y: 28 },
  { model: "tree", x: 17, y: 27 },
  { model: "tree_pink", x: 21, y: 28 },
  { model: "tree", x: 24, y: 27 },
  { model: "tree", x: 27, y: 4 },
  { model: "tree_pink", x: 26, y: 9 },
  { model: "tree", x: 28, y: 12 },
  { model: "tree", x: 26, y: 15 },
  { model: "tree_pink", x: 28, y: 18 },
  { model: "tree", x: 28, y: 27 },
];

const interactables: Interactable[] = [
  { id: "guide", x: 12.5, y: 22.5, radius: 1.6, prompt: "Talk to B.B.", action: { type: "npc", npcId: "bb" } },
  {
    id: "bulletin",
    x: 17,
    y: 22.4,
    prompt: "Read the bulletin board",
    action: {
      type: "dialog",
      speaker: "Bulletin Board",
      lines: [
        "ANDERZONE CENTRAL - PRE-ALPHA 0.1. Mind the wet paint.",
        "NOTICE: The Signal Beacon started humming again last night. Nobody has owned up.",
        "COMING SOON: Featured Board Drops, creator showcases and listening parties, right here in the plaza.",
      ],
    },
  },
  {
    id: "beacon",
    x: 14.5,
    y: 16.7,
    radius: 1.4,
    prompt: "Inspect the Signal Beacon",
    action: {
      type: "dialog",
      speaker: "Signal Beacon",
      lines: ["The beacon pulses in a pattern you almost recognise.", "Somewhere beneath the plaza, something is answering it."],
    },
  },
  {
    id: "hatch",
    x: 3.5,
    y: 24.5,
    prompt: "Examine the hatch",
    action: {
      type: "dialog",
      speaker: "Sealed Hatch",
      lines: ["A heavy hatch, warm to the touch and humming faintly.", 'Scratched into the rim: "THE NULL ZONE REMEMBERS."'],
    },
  },
  {
    id: "arcade",
    x: 8.9,
    y: 21.6,
    prompt: "Try the arcade door",
    action: {
      type: "dialog",
      speaker: "Arcade",
      lines: ["Locked. A note on the glass reads: WIRING THE CABINETS. BACK SOON.", "You can hear one machine playing its demo loop to nobody."],
    },
  },
  {
    id: "shop",
    x: 21.9,
    y: 21.6,
    prompt: "Peek into the shop",
    action: {
      type: "dialog",
      speaker: "Shop",
      lines: ["Shelves are still being stocked. For now, every piece of Home Pod furniture is free from your Build Mode catalog."],
    },
  },
  {
    id: "transit-sign",
    x: 12.5,
    y: 6.4,
    prompt: "Read the sign",
    action: {
      type: "dialog",
      speaker: "Transit Row",
      lines: ["Five gates, five regions: Pixel Paradise, Whisper Woods, The Outer Grid, The Underground and The Null Zone.", "All lines are under construction. Transit Control thanks you for your patience."],
    },
  },
  ...REGIONS.map(
    (region): Interactable => ({
      id: region.model,
      x: region.x + 1,
      y: 4.6,
      radius: 1.2,
      prompt: `Gate to ${region.name}`,
      action: {
        type: "dialog",
        speaker: "Transit Control",
        lines: [`The line to ${region.name} is still under construction.`, region.tease],
      },
    })
  ),
];

export const GUIDE_APPEARANCE: Appearance = {
  skin: "seafoam",
  hair: "none",
  hairColor: "ink",
  eyes: "happy",
  top: "suit",
  topColor: "signal",
  bottom: "pants",
  bottomColor: "white",
  shoeColor: "signal",
  hat: "helmet",
  hatColor: "signal",
  accessory: "backpack",
  accessoryColor: "signal",
  signal: "signal",
};

export const CENTRAL: RoomDef = {
  id: "central",
  name: "Anderzone Central",
  region: "Anderzone Central",
  ground: ground.rows(),
  objects,
  portals: [
    {
      id: "pod-transit",
      cells: [
        { x: 6, y: 13 },
        { x: 7, y: 13 },
        { x: 8, y: 13 },
      ],
      to: "pod",
      spawn: "door",
      label: "Home Pod",
    },
    {
      id: "adoption-door",
      cells: [
        { x: 21, y: 13 },
        { x: 22, y: 13 },
      ],
      to: "adoption",
      spawn: "door",
      label: "Dooboo Adoption Center",
    },
  ],
  spawns: {
    start: { x: 14.5, y: 23.5 },
    pod: { x: 7.5, y: 14.7 },
    adoption: { x: 22, y: 14.6 },
  },
  interactables,
  npcs: [{ id: "bb", name: "B.B.", x: 12.5, y: 22.5, front: true, left: false, appearance: GUIDE_APPEARANCE }],
  shared: true,
};
