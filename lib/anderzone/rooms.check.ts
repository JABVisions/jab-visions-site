import { MODELS } from "./art/models";
import { normalizeAppearance, appearanceKey } from "./avatar";
import { DOOBOO_VARIETIES, normalizeDoobooTraits } from "./dooboo";
import { findPath, isBlockedCell, isFree } from "./movement";
import { starterLayout } from "./pod";
import { roomPieces } from "./roomRender";
import { getRoom, isKnownRoom, roomSize, roomWalkGrid, START_ROOM } from "./rooms";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const layout = starterLayout();
const ids = ["central", "adoption", "pod"];
assert(isKnownRoom(START_ROOM) && !isKnownRoom("nowhere"), "the start room is a known room");

for (const id of ids) {
  const room = getRoom(id, layout);
  const { w, h } = roomSize(room);
  const grid = roomWalkGrid(room);
  assert(room.ground.every((row) => row.length === w), `${id}: ground rows are all the same width`);
  assert(Object.keys(room.spawns).length > 0, `${id}: has a spawn point`);

  for (const object of room.objects) {
    assert(MODELS[object.model], `${id}: object model "${object.model}" exists`);
    const def = MODELS[object.model];
    const turned = (object.rot ?? 0) % 2 === 1;
    const fw = turned ? def.d : def.w;
    const fd = turned ? def.w : def.d;
    assert(object.x >= 0 && object.y >= 0 && object.x + fw <= w && object.y + fd <= h, `${id}: "${object.model}" at ${object.x},${object.y} is inside the room`);
  }

  for (const [name, spawn] of Object.entries(room.spawns)) {
    assert(isFree(grid, spawn.x, spawn.y, 0.3), `${id}: spawn "${name}" is on walkable ground`);
    for (const portal of room.portals) {
      assert(
        !portal.cells.some((cell) => cell.x === Math.floor(spawn.x) && cell.y === Math.floor(spawn.y)),
        `${id}: spawn "${name}" is not on a portal (arriving would bounce straight back)`
      );
    }
  }

  const start = Object.values(room.spawns)[0];
  const from = { x: Math.floor(start.x), y: Math.floor(start.y) };
  const reach = (x: number, y: number) => (from.x === x && from.y === y) || findPath(grid, from, { x, y }, 20000) !== null;

  for (const portal of room.portals) {
    const target = getRoom(portal.to, layout);
    assert(target.id === portal.to, `${id}: portal "${portal.id}" leads to a real room`);
    assert(target.spawns[portal.spawn], `${id}: portal "${portal.id}" arrives at a real spawn`);
    for (const cell of portal.cells) {
      assert(!isBlockedCell(grid, cell.x, cell.y), `${id}: portal "${portal.id}" cell is walkable`);
      assert(reach(cell.x, cell.y), `${id}: portal "${portal.id}" can be reached from the spawn`);
    }
  }

  for (const thing of room.interactables) {
    const radius = thing.radius ?? 1.2;
    let reachable = false;
    for (let y = Math.floor(thing.y - radius); y <= Math.ceil(thing.y + radius) && !reachable; y++) {
      for (let x = Math.floor(thing.x - radius); x <= Math.ceil(thing.x + radius) && !reachable; x++) {
        if (isBlockedCell(grid, x, y)) continue;
        if (Math.hypot(x + 0.5 - thing.x, y + 0.5 - thing.y) > radius) continue;
        reachable = reach(x, y);
      }
    }
    assert(reachable, `${id}: interactable "${thing.id}" can be reached and used`);
    if (thing.action.type === "npc") {
      const npcId = thing.action.npcId;
      assert(room.npcs.some((npc) => npc.id === npcId), `${id}: interactable "${thing.id}" points at a real NPC`);
    }
    if (thing.action.type === "adopt") {
      const variety = thing.action.variety;
      assert(DOOBOO_VARIETIES.some((v) => v.id === variety), `${id}: nest offers a real Dooboo variety`);
    }
  }

  for (const npc of room.npcs) {
    assert(appearanceKey(normalizeAppearance(npc.appearance)) === appearanceKey(npc.appearance), `${id}: NPC "${npc.id}" uses valid avatar options`);
  }
  for (const dooboo of room.displayDooboos ?? []) {
    assert(normalizeDoobooTraits(dooboo).variety === dooboo.variety, `${id}: display Dooboo variety is valid`);
    assert(normalizeDoobooTraits(dooboo).ears === dooboo.ears && normalizeDoobooTraits(dooboo).pattern === dooboo.pattern, `${id}: display Dooboo traits are valid`);
  }

  const pieces = roomPieces(room);
  assert(pieces.length > room.objects.length, `${id}: renders ground plus at least one piece per object`);
  assert(pieces.every((piece) => piece.sw > 0 && piece.sh > 0 && piece.sx >= 0 && piece.sx + piece.sw <= piece.buf.w), `${id}: every piece is a valid slice of its image`);
}

const central = getRoom("central", layout);
assert(central.name === "Anderzone Central", "the hub is named Anderzone Central");
assert(central.shared && !getRoom("pod", layout).shared, "the plaza is shared and a Home Pod is private");
assert(new Set((getRoom("adoption", layout).displayDooboos ?? []).map((d) => d.variety)).size === DOOBOO_VARIETIES.length, "the Adoption Center shows every variety");

// Home Pod: each Drop Pad Station is something the owner can walk up to and use.
const podStations = getRoom("pod", layout).interactables;
assert(podStations.length === 1 && podStations[0].action.type === "droppad", "a new Home Pod has one usable Drop Pad Station");
assert(podStations[0].id === "station:starter-terminal", "a station is tied to its furniture piece");
const twoStationPod = getRoom("pod", [...layout, { id: "spare", furnitureId: "terminal", x: 5, y: 5, rot: 0 }]);
assert(twoStationPod.interactables.length === 2, "every station in a pod can be used");
assert(getRoom("pod", layout.filter((entry) => entry.furnitureId !== "terminal")).interactables.length === 0, "other furniture does not open the Drop Pad");
assert(central.interactables.every((thing) => thing.action.type !== "droppad"), "stations only live in Home Pods");

// Strip slicing: a wide model is cut so each strip sorts by its own frontmost cell.
const centre = central.objects.findIndex((object) => object.model === "adoption_center");
const strips = roomPieces(central).filter((piece) => piece.object === centre);
const def = MODELS.adoption_center;
assert(strips.length === def.w + def.d, "a w x d model is cut into w + d strips");
const origin = central.objects[centre];
const depths = strips.map((piece) => piece.depth);
assert(Math.max(...depths) === origin.x + origin.y + def.w + def.d - 1, "the front corner strip sorts by the front corner cell");
assert(Math.min(...depths) < Math.max(...depths), "side strips sort further back than the front corner");
assert(strips.reduce((sum, piece) => sum + piece.sw, 0) === strips[0].buf.w, "the strips cover the whole image exactly once");

console.log("anderzone room checks passed");
