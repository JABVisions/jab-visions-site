import fs from "node:fs";
import path from "node:path";
import { FURNITURE, furnitureById } from "./furniture";
import {
  History,
  POD_D,
  POD_MAX_ITEMS,
  POD_RESERVED_CELLS,
  POD_SPAWN,
  POD_W,
  addItem,
  canPlace,
  findFreeSpot,
  layoutsEqual,
  moveItem,
  placementProblem,
  podWalkGrid,
  hasStation,
  isLastStation,
  removeItem,
  rotateItem,
  sanitizeLayout,
  starterLayout,
  STATION_FURNITURE_ID,
  withStation,
  type PodItem,
  type PodLayout,
} from "./pod";
import { isFree } from "./movement";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const item = (id: string, furnitureId: string, x: number, y: number, rot: 0 | 1 | 2 | 3 = 0): PodItem => ({ id, furnitureId, x, y, rot });

// Catalog.
assert(FURNITURE.length >= 12 && FURNITURE.length <= 20, "the starter catalog has 12-20 pieces");
assert(new Set(FURNITURE.map((def) => def.id)).size === FURNITURE.length, "furniture ids are unique");

// Placement rules.
const starter = starterLayout();
assert(sanitizeLayout(starter).length === starter.length, "the starter layout is valid");
assert(isFree(podWalkGrid(starter), POD_SPAWN.x, POD_SPAWN.y, 0.3), "the starter pod leaves the spawn point clear");

assert(placementProblem([], item("a", "nope", 0, 0)) === "unknown", "unknown furniture is refused");
assert(placementProblem([], item("a", "couch", 7, 0)) === "bounds", "a 2-wide couch cannot hang off the east wall");
assert(placementProblem([], item("a", "couch", 7, 0, 1)) === null, "turned, the same couch fits against the wall");
assert(placementProblem([], item("a", "plant", -1, 0)) === "bounds", "negative cells are out of bounds");
assert(placementProblem([], item("a", "plant", 1.5, 0)) === "bounds", "furniture snaps to whole cells");
assert(placementProblem([], item("a", "plant", 0, 0, 4 as 0)) === "bounds", "rotation is 0-3");
for (const cell of POD_RESERVED_CELLS) {
  assert(placementProblem([], item("a", "plant", cell.x, cell.y)) === "reserved", "solid furniture cannot block the door");
}
assert(placementProblem([], item("a", "rug", 0, 2)) === null, "a rug may lie across the doorway");

const one = addItem([], item("a", "plant", 4, 4));
assert(one, "a plant can be placed on open floor");
assert(placementProblem(one, item("b", "plant", 4, 4)) === "overlap", "two solid pieces cannot share a cell");
assert(placementProblem(one, item("b", "rug", 3, 3)) === null, "a rug can sit under solid furniture");
assert(addItem(one, item("a", "plant", 0, 0)) === null, "an item id cannot be reused");
const withRug = addItem(one, item("r", "rug", 3, 3));
assert(withRug && placementProblem(withRug, item("r2", "rug", 4, 4)) === "overlap", "two rugs cannot overlap");

// Edits return new layouts and leave the old one untouched.
const moved = moveItem(one, "a", 5, 5);
assert(moved && moved[0].x === 5 && one[0].x === 4, "moving returns a new layout");
assert(moveItem(one, "a", 0, 3) === null, "an invalid move is refused");
assert(moveItem(one, "missing", 0, 0) === null, "moving an unknown item is refused");

const couch = addItem([], item("c", "couch", 6, 7));
assert(couch, "a couch fits in the corner");
const turned = rotateItem(couch, "c");
assert(turned && turned[0].rot === 1, "rotating advances a quarter turn");
assert(turned[0].y + 2 <= POD_D && canPlace([], turned[0]), "a turned couch is nudged back inside the wall");
let spun: PodLayout | null = couch;
for (let i = 0; i < 4 && spun; i++) spun = rotateItem(spun, "c");
assert(spun && spun[0].rot === 0, "four turns come back around");

assert(removeItem(one, "a")?.length === 0, "removing takes the item out");
assert(removeItem(one, "zzz") === null, "removing an unknown item is refused");

// Every Home Pod keeps a Drop Pad Station.
assert(hasStation(starter), "a new pod starts with a Drop Pad Station");
assert(isLastStation(starter, "starter-terminal"), "the only station is the last one");
assert(!isLastStation(starter, "starter-bed") && !isLastStation(starter, "missing"), "other pieces are not stations");
const twoStations = addItem(starter, item("spare", STATION_FURNITURE_ID, 5, 5));
assert(twoStations && !isLastStation(twoStations, "spare") && !isLastStation(twoStations, "starter-terminal"), "a spare station can go");
assert(withStation(starter) === starter, "a pod that has a station is left alone");
const stationless = starter.filter((entry) => entry.furnitureId !== STATION_FURNITURE_ID);
const healed = withStation(stationless);
assert(healed.length === stationless.length + 1 && hasStation(healed), "a pod saved without a station gets one back");
assert(healed.every((entry) => canPlace(healed, entry)), "the restored station sits in a valid spot");
assert(healed.find((entry) => entry.furnitureId === STATION_FURNITURE_ID)?.x === 3, "the station returns to its usual spot when that is free");
const blockedSpot = withStation([...stationless, item("starter-terminal", "plant", 3, 0)]);
const restored = blockedSpot.find((entry) => entry.furnitureId === STATION_FURNITURE_ID);
assert(restored && restored.id !== "starter-terminal" && canPlace(blockedSpot, restored), "a taken spot or id is worked around");

// Free-spot search respects every rule.
const spot = findFreeSpot(starter, "couch", 0);
assert(spot && canPlace(starter, item("new", "couch", spot.x, spot.y)), "findFreeSpot returns a placeable cell");
let full: PodLayout = [];
for (let y = 0; y < POD_D; y++) {
  for (let x = 0; x < POD_W; x++) {
    const next = addItem(full, item(`p${x}-${y}`, "plant", x, y));
    if (next) full = next;
  }
}
assert(full.length === POD_MAX_ITEMS, "a pod stops accepting pieces at the item cap");
assert(addItem(full, item("rr", "rug", 0, 0)) === null, "the cap applies to every layer");
const packed: PodLayout = [];
for (let y = 0; y < POD_D; y++) {
  for (let x = 0; x < POD_W; x++) packed.push(item(`q${x}-${y}`, "plant", x, y));
}
assert(findFreeSpot(packed, "plant", 0) === null, "a packed floor has no free spot");
assert(withStation(packed) === packed, "a pod with no room for a station is left as it is");

// Untrusted layouts load as the valid subset.
const dirty = sanitizeLayout([
  item("ok", "plant", 2, 2),
  item("dup", "plant", 2, 2),
  item("ok", "plant", 5, 5),
  { id: "x", furnitureId: "plant", x: "3", y: null, rot: 0 },
  { id: "hack", furnitureId: "'; drop table", x: 0, y: 0, rot: 0 },
  null,
  "junk",
]);
assert(dirty.length === 1 && dirty[0].id === "ok", "sanitizeLayout keeps only valid, non-overlapping, unique items");
assert(sanitizeLayout("nope").length === 0 && sanitizeLayout(undefined).length === 0, "non-lists load as an empty pod");

// Walk grid.
const blocked = podWalkGrid(withRug);
assert(!isFree(blocked, 4.5, 4.5, 0.2), "solid furniture blocks walking");
assert(isFree(blocked, 3.5, 3.5, 0.2), "rugs can be walked on");

assert(layoutsEqual(starter, [...starter].reverse()), "layout equality ignores order");
assert(!layoutsEqual(starter, starter.slice(1)), "a missing item is a different layout");

// Undo/redo.
const history = new History<number>(0);
history.push(1);
history.push(2);
assert(history.undo() === 1 && history.current === 1, "undo steps back");
assert(history.redo() === 2 && !history.canRedo, "redo steps forward");
history.undo();
history.push(5);
assert(!history.canRedo && (history.current as number) === 5, "a new edit clears the redo stack");
history.undo();
history.undo();
assert((history.current as number) === 0 && history.undo() === null && !history.canUndo, "undo stops at the first state");

// The SQL catalog and pod rules must match the client's, or the server would reject valid saves.
const sql = fs.readFileSync(path.resolve(__dirname, "../../supabase/sql/anderzone.sql"), "utf8");
const seed = sql.slice(sql.indexOf("anderzone-furniture-seed:start"), sql.indexOf("anderzone-furniture-seed:end"));
const rows = Array.from(seed.matchAll(/\('([a-z_]+)', '([^']+)', (\d+), (\d+), '(floor|object)'\)/g));
assert(rows.length === FURNITURE.length, `SQL seeds ${rows.length} furniture rows, the catalog has ${FURNITURE.length}`);
for (const [, id, name, width, depth, layer] of rows) {
  const def = furnitureById(id);
  assert(def, `SQL furniture "${id}" is missing from the catalog`);
  assert(
    def.name === name && def.w === Number(width) && def.d === Number(depth) && def.layer === layer,
    `SQL furniture "${id}" does not match the catalog`
  );
}
const rules = /anderzone-pod-rules: width=(\d+) depth=(\d+) max_items=(\d+) reserved=(\S+)/.exec(sql);
assert(rules, "anderzone.sql documents its pod rules");
assert(Number(rules[1]) === POD_W && Number(rules[2]) === POD_D && Number(rules[3]) === POD_MAX_ITEMS, "SQL pod size matches");
assert(rules[4] === POD_RESERVED_CELLS.map((cell) => `(${cell.x},${cell.y})`).join(","), "SQL reserved cells match");
assert(sql.includes(`c_width constant integer := ${POD_W};`) && sql.includes(`c_depth constant integer := ${POD_D};`), "SQL constants match pod size");
assert(sql.includes(`c_max_items constant integer := ${POD_MAX_ITEMS};`), "SQL item cap matches");

console.log("anderzone pod + furniture checks passed");
