import { facingFromVelocity, gridToScreen, inputToGridDir, screenToGrid } from "./iso";
import { createWalkGrid, findPath, isFree, moveWithCollision, nearestWalkable, setBlocked } from "./movement";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

// Projection round-trips.
for (const [gx, gy] of [
  [0, 0],
  [3, 1],
  [2.5, 7.25],
  [-1, 4],
]) {
  const screen = gridToScreen(gx, gy);
  const back = screenToGrid(screen.x, screen.y);
  assert(near(back.x, gx) && near(back.y, gy), `screenToGrid inverts gridToScreen at ${gx},${gy}`);
}
assert(gridToScreen(1, 0).x === 16 && gridToScreen(1, 0).y === 8, "+x runs down-right by half a tile");
assert(gridToScreen(0, 1).x === -16 && gridToScreen(0, 1).y === 8, "+y runs down-left by half a tile");
assert(gridToScreen(0, 0, 1).y === -16, "height lifts a point up the screen");

// Screen-relative input: pressing right must move right on screen and nowhere vertically.
const right = inputToGridDir(1, 0);
const rightOnScreen = gridToScreen(right.x, right.y);
assert(rightOnScreen.x > 0 && near(rightOnScreen.y, 0), "right input walks screen-right");
const down = inputToGridDir(0, 1);
const downOnScreen = gridToScreen(down.x, down.y);
assert(near(downOnScreen.x, 0) && downOnScreen.y > 0, "down input walks screen-down");
assert(near(Math.hypot(right.x, right.y), 1), "input directions are unit length");
assert(inputToGridDir(0, 0).x === 0 && inputToGridDir(0, 0).y === 0, "no input means no movement");

const facing = facingFromVelocity(1, 1, { front: false, left: true });
assert(facing.front === true && facing.left === true, "walking straight down faces front and keeps left/right");
assert(facingFromVelocity(-1, 0, { front: true, left: false }).front === false, "walking up-left shows the back view");
assert(facingFromVelocity(-1, 0, { front: true, left: false }).left === true, "walking up-left faces left");

// Collision.
const grid = createWalkGrid(6, 6);
setBlocked(grid, 3, 2);
assert(isFree(grid, 1.5, 1.5, 0.3), "open floor is free");
assert(!isFree(grid, 3.5, 2.5, 0.3), "a blocked cell is not free");
assert(!isFree(grid, 2.8, 2.5, 0.3), "a body overlapping a blocked cell is not free");
assert(!isFree(grid, 0.1, 1, 0.3), "bodies cannot hang over the edge of the map");

const stopped = moveWithCollision(grid, 2.5, 2.5, 1, 0, 0.3);
assert(stopped.x <= 2.7 + 1e-6 && near(stopped.y, 2.5), "walking into a wall stops at its face");
const slid = moveWithCollision(grid, 2.5, 2.5, 1, 0.4, 0.3);
assert(slid.y > 2.5 && slid.x <= 2.7 + 1e-6, "a diagonal push slides along the wall");
const fast = moveWithCollision(grid, 1.5, 2.5, 5, 0, 0.3);
assert(fast.x <= 2.7 + 1e-6, "a long step cannot tunnel through a blocked cell");

// Pathfinding.
const maze = createWalkGrid(5, 5);
for (let y = 0; y < 4; y++) setBlocked(maze, 2, y);
const path = findPath(maze, { x: 0, y: 0 }, { x: 4, y: 0 });
assert(path && path.length > 0, "a path exists around the wall");
assert(path[path.length - 1].x === 4 && path[path.length - 1].y === 0, "the path ends at the goal");
assert(path.every((cell) => !(cell.x === 2 && cell.y < 4)), "the path never enters a blocked cell");
let previous = { x: 0, y: 0 };
for (const cell of path) {
  assert(Math.abs(cell.x - previous.x) <= 1 && Math.abs(cell.y - previous.y) <= 1, "path steps are adjacent");
  if (cell.x !== previous.x && cell.y !== previous.y) {
    assert(
      isFree(maze, cell.x + 0.5, previous.y + 0.5, 0.01) && isFree(maze, previous.x + 0.5, cell.y + 0.5, 0.01),
      "diagonal steps never cut a corner"
    );
  }
  previous = cell;
}
setBlocked(maze, 2, 4);
assert(findPath(maze, { x: 0, y: 0 }, { x: 4, y: 0 }) === null, "a sealed wall has no path");
const fallback = nearestWalkable(maze, 2, 2);
assert(fallback && fallback.x !== 2, "nearestWalkable steps off a blocked cell");

console.log("anderzone iso + movement checks passed");
