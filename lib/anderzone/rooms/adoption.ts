import type { Appearance } from "../avatar";
import { GroundPainter, type DisplayDooboo, type RoomDef } from "./types";

/** Inside the Dooboo Adoption Center: six nests, one Dooboo of each variety. */

const DISPLAY: DisplayDooboo[] = [
  { variety: "bubbleboo", ears: "bat", pattern: "belly", x: 2, y: 3 },
  { variety: "zappaboo", ears: "floppy", pattern: "plain", x: 5, y: 3 },
  { variety: "mossboo", ears: "round", pattern: "spots", x: 8, y: 3 },
  { variety: "frostboo", ears: "tuft", pattern: "socks", x: 2, y: 6 },
  { variety: "nibbaboo", ears: "bat", pattern: "mask", x: 5, y: 6 },
  { variety: "emberboo", ears: "floppy", pattern: "stripes", x: 8, y: 6 },
];

export const CARETAKER_APPEARANCE: Appearance = {
  skin: "amber",
  hair: "puffs",
  hairColor: "pink",
  eyes: "happy",
  top: "hoodie",
  topColor: "pink",
  bottom: "pants",
  bottomColor: "white",
  shoeColor: "pink",
  hat: "none",
  hatColor: "pink",
  accessory: "scarf",
  accessoryColor: "mint",
  signal: "pink",
};

export const ADOPTION: RoomDef = {
  id: "adoption",
  name: "Dooboo Adoption Center",
  region: "Anderzone Central",
  ground: new GroundPainter(10, 8, "k").set(0, 4, "c").rows(),
  objects: [
    { model: "counter", x: 4, y: 1 },
    { model: "dooboo_toybox", x: 1, y: 0 },
    { model: "dooboo_tower", x: 8, y: 0 },
    { model: "plant", x: 9, y: 0 },
    { model: "toy_ball", x: 6, y: 5 },
    { model: "dooboo_bowl", x: 3, y: 7 },
    ...DISPLAY.map((dooboo) => ({ model: "nest", x: dooboo.x, y: dooboo.y, walkable: false })),
  ],
  portals: [{ id: "exit", cells: [{ x: 0, y: 4 }], to: "central", spawn: "adoption", label: "Anderzone Central" }],
  spawns: { door: { x: 1.6, y: 4.5 } },
  interactables: [
    { id: "caretaker", x: 5, y: 2.3, radius: 1.3, prompt: "Talk to Nana Dew", action: { type: "npc", npcId: "nana" } },
    ...DISPLAY.map((dooboo) => ({
      id: `nest-${dooboo.variety}`,
      x: dooboo.x + 0.5,
      y: dooboo.y + 0.5,
      radius: 1.45,
      prompt: "Meet this Dooboo",
      action: { type: "adopt" as const, variety: dooboo.variety },
    })),
  ],
  npcs: [{ id: "nana", name: "Nana Dew", x: 5, y: 0.6, front: true, left: true, appearance: CARETAKER_APPEARANCE }],
  displayDooboos: DISPLAY.map((dooboo) => ({ ...dooboo, x: dooboo.x + 0.5, y: dooboo.y + 0.5 })),
  walls: {
    color: 0xffd9ec,
    trim: 0xe07ab8,
    doorCell: 4,
    doorColor: 0xff4fd8,
    leftWindows: [1, 6],
    rightWindows: [1, 8],
    posters: [3, 6],
  },
  shared: true,
};
