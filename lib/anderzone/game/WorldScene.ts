import * as Phaser from "phaser";
import { renderHeart, renderQuestArrow } from "../art/fxArt";
import { AVATAR_FRAME_H } from "../art/avatarArt";
import type { Appearance } from "../avatar";
import { doobooMood, type Dooboo } from "../dooboo";
import { EMOTE_COOLDOWN_MS, type EmoteId } from "../emotes";
import { furnitureById } from "../furniture";
import { facingFromVelocity, gridToScreen, inputToGridDir, screenToGrid } from "../iso";
import { findPath, isBlockedCell, isFree, moveWithCollision, nearestWalkable, type WalkGrid } from "../movement";
import { MAX_PEERS, type PeerInfo, type PeerMove, type ZoneTransport } from "../net/types";
import { POD_D, POD_RESERVED_CELLS, POD_W, footprintOf, placementProblem, type PodItem, type PodLayout } from "../pod";
import { DEPTH_FLOOR_DECOR, modelSprite, objectPieces, roomBackdrop, type DrawPiece } from "../roomRender";
import { POD_ROOM, START_ROOM, getRoom, roomWalkGrid, type Interactable, type RoomDef } from "../rooms";
import { Ander, DEPTH_OVERLAY, Pet, ensureFrame, ensureTexture, type LabelStyle } from "./actors";

const WALK_SPEED = 3.6;
const BODY_R = 0.28;
const PET_R = 0.2;
const SEND_EVERY_MS = 125;
/** Look and Drop Pad changes are announced at most this often. */
const INFO_EVERY_MS = 600;
const VOID = { r: 18, g: 11, b: 46 };

export type NetStatus = "solo" | "connecting" | "online" | "offline";

export type WorldCallbacks = {
  /** The scene has booted and its control methods are safe to call. */
  onReady(): void;
  onRoom(room: { id: string; name: string; shared: boolean }): void;
  /** The thing the interact button would use right now, or null. */
  onPrompt(label: string | null): void;
  onInteract(interactable: Interactable): void;
  onDooboo(): void;
  onPeerTap(peer: PeerInfo): void;
  onPeers(count: number, status: NetStatus): void;
  onBuildSelect(id: string | null): void;
  onBuildMove(id: string, x: number, y: number): void;
};

export type WorldOptions = {
  fontFamily: string;
  self: PeerInfo;
  podLayout: PodLayout;
  dooboo: Dooboo | null;
  transport: ZoneTransport | null;
  reducedMotion: boolean;
  textScale: number;
  hiddenPeers: string[];
  questStep: string | null;
  callbacks: WorldCallbacks;
};

type Point = { x: number; y: number };

type PetBrain = {
  pet: Pet;
  mode: "follow" | "rest" | "errand";
  restSince: number;
  nextWhim: number;
  poseUntil: number;
  asleep: boolean;
  path: Point[];
  stuck: number;
  errand: "sleep" | "happy" | "hop" | null;
  /** Remote players' Dooboos only follow; they do not run errands. */
  simple: boolean;
  sleepy: boolean;
};

type Peer = {
  info: PeerInfo;
  ander: Ander;
  brain: PetBrain | null;
  tx: number;
  ty: number;
  lastEmote: number;
};

type ObjectGroup = { itemId: string | null; images: Phaser.GameObjects.Image[] };

type Drag = { id: string; dx: number; dy: number; x: number; y: number; fromX: number; fromY: number; valid: boolean };

type Prompt = { key: string; label: string; x: number; y: number; interactable: Interactable | null };

/** Where the quest pointer hovers for each step, per room. */
const QUEST_TARGETS: Record<string, Record<string, { x: number; y: number; lift: number }>> = {
  central: {
    meet_guide: { x: 12.5, y: 22.5, lift: AVATAR_FRAME_H + 10 },
    visit_pod: { x: 7.5, y: 13.5, lift: 8 },
    place_furniture: { x: 7.5, y: 13.5, lift: 8 },
    adopt_dooboo: { x: 22, y: 13.5, lift: 8 },
  },
  adoption: {
    adopt_dooboo: { x: 5, y: 0.6, lift: AVATAR_FRAME_H + 10 },
  },
};

export class WorldScene extends Phaser.Scene {
  private readonly options: WorldOptions;
  private self: PeerInfo;
  private layout: PodLayout;
  private dooboo: Dooboo | null;
  private reducedMotion: boolean;
  private textScale: number;
  private hidden: Set<string>;
  private questStep: string | null;

  private room!: RoomDef;
  private grid!: WalkGrid;
  private player!: Ander;
  private petBrain: PetBrain | null = null;
  private readonly npcs = new Map<string, Ander>();
  private displayPets: Pet[] = [];
  private readonly peers = new Map<string, Peer>();
  private backdrop: Phaser.GameObjects.Image[] = [];
  private objectGroups: ObjectGroup[] = [];
  private roomBounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 };

  private readonly keys = new Set<string>();
  private joystick: Point = { x: 0, y: 0 };
  private path: Point[] = [];
  private pathStuck = 0;
  private pendingInteract: string | null = null;
  private inputEnabled = true;
  private transitioning = false;
  private zoom = 0;
  private insetBottom = 0;
  /** Screen pixels covered by the Drop Pad. The view stays full size; only the focus point shifts. */
  private readonly focusInset = { right: 0, bottom: 0 };
  private readonly focusGoal = { right: 0, bottom: 0 };
  private readonly followTarget = { x: 0, y: 0 };

  private prompt: Prompt | null = null;
  private marker!: Phaser.GameObjects.Graphics;
  private arrow!: Phaser.GameObjects.Image;
  private buildOverlay!: Phaser.GameObjects.Graphics;
  private selection!: Phaser.GameObjects.Graphics;

  private buildMode = false;
  private selectedId: string | null = null;
  private drag: Drag | null = null;
  /** Where the camera looks while building, so a small screen can pan around the pod. */
  private buildFocus: Point | null = null;
  private pan: { startX: number; startY: number; focusX: number; focusY: number; moved: boolean } | null = null;

  private netStatus: NetStatus = "solo";
  private lastSent = 0;
  private lastSentMove: PeerMove | null = null;
  private lastEmote = 0;
  private lastInfoAt = 0;
  private infoTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: WorldOptions) {
    super("anderzone-world");
    this.options = options;
    this.self = options.self;
    this.layout = options.podLayout;
    this.dooboo = options.dooboo;
    this.reducedMotion = options.reducedMotion;
    this.textScale = options.textScale;
    this.hidden = new Set(options.hiddenPeers);
    this.questStep = options.questStep;
  }

  // ---------------------------------------------------------------------------
  // Setup
  // ---------------------------------------------------------------------------

  create() {
    this.zoom = this.pickZoom();
    this.cameras.main.setBackgroundColor(0x120b2e);

    ensureTexture(this, "az-arrow", renderQuestArrow());
    ensureTexture(this, "az-heart", renderHeart());
    this.marker = this.add.graphics().setDepth(DEPTH_FLOOR_DECOR + 6000);
    this.buildOverlay = this.add.graphics().setDepth(DEPTH_FLOOR_DECOR + 4000);
    this.selection = this.add.graphics().setDepth(DEPTH_FLOOR_DECOR + 5000);
    this.arrow = this.add.image(0, 0, "az-arrow").setOrigin(0.5, 1).setDepth(DEPTH_OVERLAY + 2).setVisible(false);

    this.player = new Ander(this, this.self.appearance, this.self.name, "#d4ff3a", this.labelStyle());
    this.player.padStill = this.reducedMotion;
    this.player.setPad(this.self.pad);

    this.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => this.pointerDown(pointer));
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (pointer: Phaser.Input.Pointer) => this.pointerMove(pointer));
    this.input.on(Phaser.Input.Events.POINTER_UP, (pointer: Phaser.Input.Pointer) => this.pointerUp(pointer));
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, () => this.pointerUp());

    const keyboard = this.input.keyboard;
    keyboard?.on("keydown", (event: KeyboardEvent) => this.keyDown(event));
    keyboard?.on("keyup", (event: KeyboardEvent) => this.keys.delete(event.code));
    const clearKeys = () => this.keys.clear();
    window.addEventListener("blur", clearKeys);

    this.scale.on(Phaser.Scale.Events.RESIZE, () => this.layoutCamera(true));
    const stop = () => {
      window.removeEventListener("blur", clearKeys);
      if (this.infoTimer) clearTimeout(this.infoTimer);
      this.infoTimer = null;
      this.options.transport?.leave();
    };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, stop);
    this.events.once(Phaser.Scenes.Events.DESTROY, stop);

    if (this.dooboo) {
      const sleepy = doobooMood(this.dooboo.lastCaredAt) === "sleepy";
      this.petBrain = this.makeBrain(new Pet(this, this.dooboo.traits, this.dooboo.name, this.labelStyle()), false, sleepy);
    }

    this.buildRoom(START_ROOM, "start");
    this.options.callbacks.onReady();
  }

  private labelStyle(): LabelStyle {
    return { fontFamily: this.options.fontFamily, zoom: this.zoom, textScale: this.textScale };
  }

  private pickZoom(): number {
    const viewW = this.scale.width;
    const viewH = Math.max(120, this.scale.height - this.insetBottom);
    return Math.max(2, Math.round(Math.min(viewW / 400, viewH / 270)));
  }

  // ---------------------------------------------------------------------------
  // Rooms
  // ---------------------------------------------------------------------------

  private addPiece(piece: DrawPiece): Phaser.GameObjects.Image {
    const texture = ensureTexture(this, piece.texture, piece.buf);
    const whole = piece.sx === 0 && piece.sy === 0 && piece.sw === piece.buf.w && piece.sh === piece.buf.h;
    const frame = whole ? undefined : ensureFrame(texture, `s${piece.sx}:${piece.sw}`, piece.sx, piece.sy, piece.sw, piece.sh);
    return this.add.image(piece.x, piece.y, piece.texture, frame).setOrigin(0, 0).setDepth(piece.depth);
  }

  private clearRoom() {
    for (const image of this.backdrop) image.destroy();
    this.backdrop = [];
    this.clearObjects();
    for (const npc of this.npcs.values()) npc.destroy();
    this.npcs.clear();
    for (const pet of this.displayPets) pet.destroy();
    this.displayPets = [];
    this.clearPeers();
    this.setPrompt(null);
  }

  private clearObjects() {
    for (const group of this.objectGroups) for (const image of group.images) image.destroy();
    this.objectGroups = [];
  }

  private clearPeers() {
    for (const peer of this.peers.values()) {
      peer.ander.destroy();
      peer.brain?.pet.destroy();
    }
    this.peers.clear();
  }

  private buildRoom(roomId: string, spawnId: string) {
    this.clearRoom();
    this.room = getRoom(roomId, this.layout);
    this.grid = roomWalkGrid(this.room);

    const backdrop = roomBackdrop(this.room);
    this.backdrop = backdrop.map((piece) => this.addPiece(piece));
    const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    const grow = (piece: DrawPiece) => {
      bounds.minX = Math.min(bounds.minX, piece.x);
      bounds.minY = Math.min(bounds.minY, piece.y);
      bounds.maxX = Math.max(bounds.maxX, piece.x + piece.sw);
      bounds.maxY = Math.max(bounds.maxY, piece.y + piece.sh);
    };
    backdrop.forEach(grow);
    this.room.objects.forEach((object, index) => objectPieces(object, index).forEach(grow));
    // Head room so name tags and emote bubbles at the back edge stay on screen.
    this.roomBounds = { minX: bounds.minX - 24, minY: bounds.minY - 56, maxX: bounds.maxX + 24, maxY: bounds.maxY + 24 };

    this.rebuildObjects();

    for (const npc of this.room.npcs) {
      const ander = new Ander(this, npc.appearance, npc.name, "#9af0ff", this.labelStyle());
      ander.x = npc.x;
      ander.y = npc.y;
      ander.facing = { front: npc.front, left: npc.left };
      this.npcs.set(npc.id, ander);
    }
    for (const dooboo of this.room.displayDooboos ?? []) {
      const pet = new Pet(this, dooboo, null, this.labelStyle());
      pet.x = dooboo.x;
      pet.y = dooboo.y;
      pet.facing = { front: true, left: this.displayPets.length % 2 === 1 };
      this.displayPets.push(pet);
    }

    const spawn = this.room.spawns[spawnId] ?? Object.values(this.room.spawns)[0];
    this.player.x = spawn.x;
    this.player.y = spawn.y;
    this.player.moving = false;
    this.player.facing = { front: true, left: false };
    this.path = [];
    this.pendingInteract = null;
    if (this.petBrain) this.placePetNear(this.petBrain, this.player);

    this.drawBuildOverlay();
    this.refreshSelection();
    this.layoutCamera(true);
    this.joinRoom();
    this.options.callbacks.onRoom({ id: this.room.id, name: this.room.name, shared: this.room.shared });
  }

  private rebuildObjects(layout?: PodLayout) {
    this.clearObjects();
    const room = layout && this.room.id === POD_ROOM ? getRoom(POD_ROOM, layout) : this.room;
    const items = this.room.id === POD_ROOM ? layout ?? this.layout : null;
    room.objects.forEach((object, index) => {
      this.objectGroups.push({
        itemId: items ? items[index]?.id ?? null : null,
        images: objectPieces(object, index).map((piece) => this.addPiece(piece)),
      });
    });
  }

  private changeRoom(roomId: string, spawnId: string) {
    if (this.transitioning) return;
    this.transitioning = true;
    this.path = [];
    this.player.moving = false;
    const camera = this.cameras.main;
    const swap = () => {
      this.buildRoom(roomId, spawnId);
      this.transitioning = false;
      if (!this.reducedMotion) camera.fadeIn(160, VOID.r, VOID.g, VOID.b);
    };
    if (this.reducedMotion) {
      swap();
      return;
    }
    camera.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, swap);
    camera.fadeOut(140, VOID.r, VOID.g, VOID.b);
  }

  private layoutCamera(snap: boolean) {
    const camera = this.cameras.main;
    const viewW = this.scale.width;
    const viewH = Math.max(120, this.scale.height - this.insetBottom);
    const zoom = this.pickZoom();
    if (zoom !== this.zoom) {
      this.zoom = zoom;
      this.restyleLabels();
    }
    camera.setViewport(0, 0, viewW, viewH);
    camera.setZoom(zoom);

    const offset = this.applyCameraBounds();
    this.updateFollowTarget();
    const lerp = this.reducedMotion ? 1 : 0.18;
    camera.startFollow(this.followTarget, true, lerp, lerp, offset.x, offset.y);
    if (snap) camera.centerOn(this.followTarget.x - offset.x, this.followTarget.y - offset.y);
  }

  /**
   * Limit the camera to the room, and return how far the followed point sits
   * from the middle of the screen. While the Drop Pad covers part of the
   * screen, the player is kept in the middle of what is left.
   */
  private applyCameraBounds(): Point {
    const camera = this.cameras.main;
    const visibleW = camera.width / this.zoom;
    const visibleH = camera.height / this.zoom;
    const coveredW = this.focusInset.right / this.zoom;
    const coveredH = this.focusInset.bottom / this.zoom;
    const bounds = this.roomBounds;
    let x = bounds.minX;
    let w = bounds.maxX - bounds.minX;
    let y = bounds.minY;
    let h = bounds.maxY - bounds.minY;
    // A room smaller than the screen is centred rather than pinned to a corner.
    if (w < visibleW) {
      x = (bounds.minX + bounds.maxX) / 2 - visibleW / 2;
      w = visibleW;
    }
    if (h < visibleH) {
      y = (bounds.minY + bounds.maxY) / 2 - visibleH / 2;
      h = visibleH;
    }
    camera.setBounds(Math.floor(x), Math.floor(y), Math.ceil(w + coveredW), Math.ceil(h + coveredH));
    return { x: -Math.round(coveredW / 2), y: -Math.round(coveredH / 2) };
  }

  /** Slide the focus point toward where the Drop Pad leaves room for it. */
  private stepFocus() {
    const now = this.focusInset;
    const goal = this.focusGoal;
    if (now.right === goal.right && now.bottom === goal.bottom) return;
    const ease = (from: number, to: number) => (this.reducedMotion || Math.abs(to - from) < 2 ? to : from + (to - from) * 0.3);
    now.right = ease(now.right, goal.right);
    now.bottom = ease(now.bottom, goal.bottom);
    const offset = this.applyCameraBounds();
    this.cameras.main.setFollowOffset(offset.x, offset.y);
  }

  private updateFollowTarget() {
    if (this.buildMode && this.buildFocus) {
      this.followTarget.x = Math.round(this.buildFocus.x);
      this.followTarget.y = Math.round(this.buildFocus.y);
      return;
    }
    const at = gridToScreen(this.player.x, this.player.y);
    this.followTarget.x = Math.round(at.x);
    this.followTarget.y = Math.round(at.y) - 14;
  }

  /** Bring a piece into view if it is off screen or close to the edge. */
  private revealItem(id: string) {
    const item = this.layout.find((entry) => entry.id === id);
    const def = item && furnitureById(item.furnitureId);
    if (!item || !def || !this.buildMode) return;
    const foot = footprintOf(item, def);
    const centre = gridToScreen(foot.x + foot.w / 2, foot.y + foot.d / 2);
    const view = this.cameras.main.worldView;
    const margin = 28;
    const inside =
      centre.x > view.x + margin && centre.x < view.right - margin && centre.y > view.y + margin + 16 && centre.y < view.bottom - margin;
    if (!inside) this.buildFocus = { x: centre.x, y: centre.y - 8 };
  }

  private restyleLabels() {
    const style = this.labelStyle();
    this.player.setLabelStyle(style);
    this.petBrain?.pet.setLabelStyle(style);
    for (const npc of this.npcs.values()) npc.setLabelStyle(style);
    for (const peer of this.peers.values()) {
      peer.ander.setLabelStyle(style);
      peer.brain?.pet.setLabelStyle(style);
    }
  }

  // ---------------------------------------------------------------------------
  // Input
  // ---------------------------------------------------------------------------

  private keyDown(event: KeyboardEvent) {
    const target = event.target as HTMLElement | null;
    const tag = target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
    if (!this.inputEnabled) return;
    if (event.code === "KeyE" || event.code === "Space" || event.code === "Enter") {
      // A focused button already handles Space and Enter itself.
      if (tag === "BUTTON" || tag === "A") return;
      if (!event.repeat) this.interact();
      return;
    }
    this.keys.add(event.code);
  }

  private pointXY(pointer: Phaser.Input.Pointer): [number, number] {
    const point = this.worldPoint(pointer);
    return [point.x, point.y];
  }

  private worldPoint(pointer: Phaser.Input.Pointer): Point {
    const point = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    return { x: point.x, y: point.y };
  }

  private pointerDown(pointer: Phaser.Input.Pointer) {
    if (!this.inputEnabled || this.transitioning) return;
    const point = this.worldPoint(pointer);
    if (this.buildMode && this.room.id === POD_ROOM) {
      if (this.buildPointerDown(point)) return;
      // Empty floor: a drag pans the view, a tap deselects or walks there.
      this.pan = { startX: pointer.x, startY: pointer.y, focusX: this.followTarget.x, focusY: this.followTarget.y, moved: false };
      return;
    }

    let tapped: Peer | null = null;
    for (const peer of this.peers.values()) {
      if (!peer.ander.hit(point.x, point.y)) continue;
      if (!tapped || peer.ander.x + peer.ander.y > tapped.ander.x + tapped.ander.y) tapped = peer;
    }
    if (tapped) {
      this.options.callbacks.onPeerTap(tapped.info);
      return;
    }
    if (this.petBrain?.pet.hit(point.x, point.y)) {
      this.options.callbacks.onDooboo();
      return;
    }

    const grid = screenToGrid(point.x, point.y);
    let target: Interactable | null = null;
    for (const [id, npc] of this.npcs) {
      if (!npc.hit(point.x, point.y)) continue;
      target = this.room.interactables.find((thing) => thing.action.type === "npc" && thing.action.npcId === id) ?? null;
    }
    if (!target && !this.buildMode) {
      let best = 0.9;
      for (const thing of this.room.interactables) {
        const distance = Math.hypot(thing.x - grid.x, thing.y - grid.y);
        if (distance < best) {
          best = distance;
          target = thing;
        }
      }
    }
    if (target) {
      this.approach(target);
      return;
    }
    this.walkTo(grid.x, grid.y);
  }

  private pointerMove(pointer: Phaser.Input.Pointer) {
    if (this.pan) {
      const dx = pointer.x - this.pan.startX;
      const dy = pointer.y - this.pan.startY;
      if (!this.pan.moved && Math.hypot(dx, dy) < 8) return;
      this.pan.moved = true;
      const bounds = this.roomBounds;
      this.buildFocus = {
        x: Phaser.Math.Clamp(this.pan.focusX - dx / this.zoom, bounds.minX, bounds.maxX),
        y: Phaser.Math.Clamp(this.pan.focusY - dy / this.zoom, bounds.minY, bounds.maxY),
      };
      return;
    }
    if (!this.drag) return;
    const point = this.worldPoint(pointer);
    const grid = screenToGrid(point.x, point.y);
    const item = this.layout.find((entry) => entry.id === this.drag?.id);
    const def = item && furnitureById(item.furnitureId);
    if (!item || !def) return;
    const foot = footprintOf(item, def);
    const x = Phaser.Math.Clamp(Math.floor(grid.x) - this.drag.dx, 0, POD_W - foot.w);
    const y = Phaser.Math.Clamp(Math.floor(grid.y) - this.drag.dy, 0, POD_D - foot.d);
    if (x === this.drag.x && y === this.drag.y) return;
    this.drag.x = x;
    this.drag.y = y;
    const moved: PodItem = { ...item, x, y };
    this.drag.valid = placementProblem(this.layout, moved) === null;
    this.rebuildObjects(this.layout.map((entry) => (entry.id === moved.id ? moved : entry)));
    this.refreshSelection();
  }

  private pointerUp(pointer?: Phaser.Input.Pointer) {
    const pan = this.pan;
    this.pan = null;
    if (pan && !pan.moved && pointer && this.buildMode) {
      if (this.selectedId) {
        this.selectedId = null;
        this.options.callbacks.onBuildSelect(null);
        this.refreshSelection();
      } else {
        const grid = screenToGrid(...this.pointXY(pointer));
        this.walkTo(grid.x, grid.y);
      }
      return;
    }
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    const moved = drag.x !== drag.fromX || drag.y !== drag.fromY;
    if (moved && drag.valid) {
      // The editor owns the layout; it answers by calling setPodLayout.
      this.options.callbacks.onBuildMove(drag.id, drag.x, drag.y);
    } else if (moved) {
      this.rebuildObjects();
    }
    this.refreshSelection();
  }

  private cellOf(point: Point) {
    return { x: Math.floor(point.x), y: Math.floor(point.y) };
  }

  private walkTo(gx: number, gy: number) {
    const start = this.cellOf(this.player);
    let goal = { x: Math.floor(gx), y: Math.floor(gy) };
    let exact = true;
    if (isBlockedCell(this.grid, goal.x, goal.y)) {
      const near = nearestWalkable(this.grid, goal.x, goal.y, 3);
      if (!near) return;
      goal = near;
      exact = false;
    }
    const cells = start.x === goal.x && start.y === goal.y ? [] : findPath(this.grid, start, goal);
    if (!cells) return;
    this.path = cells.map((cell) => ({ x: cell.x + 0.5, y: cell.y + 0.5 }));
    if (exact && isFree(this.grid, gx, gy, BODY_R)) {
      if (this.path.length) this.path[this.path.length - 1] = { x: gx, y: gy };
      else this.path = [{ x: gx, y: gy }];
    }
    this.pathStuck = 0;
    this.pendingInteract = null;
  }

  /** Use something if it is in reach, otherwise walk up to it first. */
  private approach(thing: Interactable) {
    const radius = thing.radius ?? 1.2;
    if (Math.hypot(thing.x - this.player.x, thing.y - this.player.y) <= radius) {
      this.use(thing);
      return;
    }
    let best: Point | null = null;
    let bestDistance = Infinity;
    for (let y = Math.floor(thing.y - radius); y <= Math.ceil(thing.y + radius); y++) {
      for (let x = Math.floor(thing.x - radius); x <= Math.ceil(thing.x + radius); x++) {
        if (isBlockedCell(this.grid, x, y)) continue;
        if (Math.hypot(x + 0.5 - thing.x, y + 0.5 - thing.y) > radius - 0.1) continue;
        const distance = Math.hypot(x + 0.5 - this.player.x, y + 0.5 - this.player.y);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = { x: x + 0.5, y: y + 0.5 };
        }
      }
    }
    if (!best) return;
    this.walkTo(best.x, best.y);
    this.pendingInteract = thing.id;
  }

  private use(thing: Interactable) {
    this.path = [];
    this.pendingInteract = null;
    if (Math.hypot(thing.x - this.player.x, thing.y - this.player.y) > 0.05) {
      this.player.facing = facingFromVelocity(thing.x - this.player.x, thing.y - this.player.y, this.player.facing);
    }
    if (thing.action.type === "npc") {
      const npc = this.npcs.get(thing.action.npcId);
      if (npc) {
        const facing = facingFromVelocity(this.player.x - npc.x, this.player.y - npc.y, npc.facing);
        npc.facing = facing;
      }
    }
    this.options.callbacks.onInteract(thing);
  }

  // ---------------------------------------------------------------------------
  // Update loop
  // ---------------------------------------------------------------------------

  update(time: number, deltaMs: number) {
    const dt = Math.min(0.05, deltaMs / 1000);
    if (!this.transitioning) {
      this.updatePlayer(dt);
      this.checkPortal();
    }
    this.player.update(time);
    this.updateFollowTarget();
    this.stepFocus();

    if (this.petBrain) {
      this.updatePet(this.petBrain, this.player, dt, time);
      this.petBrain.pet.update(time, this.player);
    }
    for (const npc of this.npcs.values()) npc.update(time);
    this.displayPets.forEach((pet, index) => {
      // Display Dooboos take turns doing a little happy bounce.
      const beat = Math.floor(time / 2400) % (this.displayPets.length * 2);
      pet.pose = !this.reducedMotion && beat === index * 2 ? "happy" : "idle";
      pet.update(time);
    });
    this.updatePeers(dt, time);
    this.updatePrompt();
    this.updateMarkers(time);
    this.sendPosition(time);
  }

  private updatePlayer(dt: number) {
    const player = this.player;
    let dirX = 0;
    let dirY = 0;
    let speed = WALK_SPEED;

    if (this.inputEnabled) {
      const keys = this.keys;
      const ix =
        (keys.has("ArrowRight") || keys.has("KeyD") ? 1 : 0) - (keys.has("ArrowLeft") || keys.has("KeyA") ? 1 : 0) + this.joystick.x;
      const iy =
        (keys.has("ArrowDown") || keys.has("KeyS") ? 1 : 0) - (keys.has("ArrowUp") || keys.has("KeyW") ? 1 : 0) + this.joystick.y;
      const magnitude = Math.hypot(ix, iy);
      if (magnitude > 0.15) {
        this.path = [];
        this.pendingInteract = null;
        const dir = inputToGridDir(ix, iy);
        dirX = dir.x;
        dirY = dir.y;
        speed *= Math.min(1, magnitude);
      }
    }

    const step = speed * dt;
    if (dirX === 0 && dirY === 0 && this.path.length) {
      const next = this.path[0];
      const dx = next.x - player.x;
      const dy = next.y - player.y;
      const distance = Math.hypot(dx, dy);
      if (distance <= step) {
        player.x = next.x;
        player.y = next.y;
        this.path.shift();
        player.moving = this.path.length > 0;
        if (!this.path.length) this.arrived();
        return;
      }
      dirX = dx / distance;
      dirY = dy / distance;
    }

    if (dirX === 0 && dirY === 0) {
      player.moving = false;
      return;
    }
    const moved = moveWithCollision(this.grid, player.x, player.y, dirX * step, dirY * step, BODY_R);
    const travelled = Math.hypot(moved.x - player.x, moved.y - player.y);
    player.x = moved.x;
    player.y = moved.y;
    player.facing = facingFromVelocity(dirX, dirY, player.facing);
    player.moving = travelled > 1e-4;
    if (this.path.length) {
      this.pathStuck = travelled < step * 0.3 ? this.pathStuck + dt : 0;
      if (this.pathStuck > 0.4) {
        this.path = [];
        this.pendingInteract = null;
      }
    }
  }

  private arrived() {
    const id = this.pendingInteract;
    this.pendingInteract = null;
    if (!id) return;
    const thing = this.room.interactables.find((entry) => entry.id === id);
    if (thing && Math.hypot(thing.x - this.player.x, thing.y - this.player.y) <= (thing.radius ?? 1.2)) this.use(thing);
  }

  private checkPortal() {
    if (this.buildMode) return;
    const cell = this.cellOf(this.player);
    const portal = this.room.portals.find((entry) => entry.cells.some((c) => c.x === cell.x && c.y === cell.y));
    if (portal) this.changeRoom(portal.to, portal.spawn);
  }

  private unstick() {
    if (isFree(this.grid, this.player.x, this.player.y, BODY_R)) return;
    const cell = this.cellOf(this.player);
    const free = nearestWalkable(this.grid, cell.x, cell.y, 8);
    if (free) {
      this.player.x = free.x + 0.5;
      this.player.y = free.y + 0.5;
    }
    this.path = [];
  }

  // ---------------------------------------------------------------------------
  // Dooboos
  // ---------------------------------------------------------------------------

  private makeBrain(pet: Pet, simple: boolean, sleepy: boolean): PetBrain {
    return {
      pet,
      mode: "follow",
      restSince: 0,
      nextWhim: 0,
      poseUntil: 0,
      asleep: false,
      path: [],
      stuck: 0,
      errand: null,
      simple,
      sleepy,
    };
  }

  private placePetNear(brain: PetBrain, owner: Point) {
    // Screen-left and screen-right first, so the Dooboo is not hidden behind its owner.
    const spots = [
      { x: owner.x - 0.6, y: owner.y + 0.6 },
      { x: owner.x + 0.6, y: owner.y - 0.6 },
      { x: owner.x - 0.8, y: owner.y },
      { x: owner.x, y: owner.y + 0.8 },
      { x: owner.x + 0.8, y: owner.y },
      { x: owner.x, y: owner.y - 0.8 },
      { x: owner.x - 0.7, y: owner.y - 0.7 },
    ];
    const spot = spots.find((candidate) => isFree(this.grid, candidate.x, candidate.y, PET_R)) ?? owner;
    brain.pet.x = spot.x;
    brain.pet.y = spot.y;
    brain.mode = "follow";
    brain.path = [];
    brain.stuck = 0;
    brain.errand = null;
    brain.asleep = false;
    brain.pet.pose = "idle";
  }

  /** Step a Dooboo toward a point. Returns how far it actually got. */
  private stepPet(brain: PetBrain, target: Point, speed: number, dt: number): number {
    const pet = brain.pet;
    const dx = target.x - pet.x;
    const dy = target.y - pet.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 1e-4) return 0;
    const step = Math.min(distance, speed * dt);
    const moved = moveWithCollision(this.grid, pet.x, pet.y, (dx / distance) * step, (dy / distance) * step, PET_R);
    const travelled = Math.hypot(moved.x - pet.x, moved.y - pet.y);
    pet.x = moved.x;
    pet.y = moved.y;
    pet.facing = facingFromVelocity(dx, dy, pet.facing);
    pet.pose = "hop";
    brain.stuck = travelled < step * 0.3 ? brain.stuck + dt : Math.max(0, brain.stuck - dt);
    return travelled;
  }

  private updatePet(brain: PetBrain, owner: Point, dt: number, time: number) {
    const pet = brain.pet;
    const distance = Math.hypot(owner.x - pet.x, owner.y - pet.y);
    if (distance > 8 || !isFree(this.grid, pet.x, pet.y, PET_R)) {
      this.placePetNear(brain, owner);
      return;
    }

    if (brain.mode !== "follow" && distance > (brain.mode === "errand" ? 5 : 2)) {
      brain.mode = "follow";
      brain.path = [];
      brain.asleep = false;
      brain.errand = null;
    }

    if (brain.mode === "follow") {
      if (distance <= 1.15) {
        brain.mode = "rest";
        brain.restSince = time;
        brain.nextWhim = time + 4000 + Math.random() * 4000;
        brain.path = [];
        pet.pose = "idle";
        return;
      }
      let target: Point = owner;
      if (brain.path.length) {
        target = brain.path[0];
        if (Math.hypot(target.x - pet.x, target.y - pet.y) < 0.15) {
          brain.path.shift();
          return;
        }
      }
      this.stepPet(brain, target, distance > 2.2 ? WALK_SPEED * 1.15 : WALK_SPEED * 0.85, dt);
      if (brain.stuck > 0.45) {
        brain.stuck = 0;
        const cells = brain.path.length ? null : findPath(this.grid, this.cellOf(pet), this.cellOf(owner), 1500);
        if (cells && cells.length > 1) brain.path = cells.slice(0, -1).map((cell) => ({ x: cell.x + 0.5, y: cell.y + 0.5 }));
        else this.placePetNear(brain, owner);
      }
      return;
    }

    if (brain.mode === "errand") {
      const target = brain.path[0];
      if (!target) {
        brain.mode = "rest";
        brain.restSince = time;
        if (brain.errand === "sleep") {
          brain.asleep = true;
          pet.pose = "sleep";
          brain.nextWhim = Infinity;
        } else {
          pet.pose = brain.errand === "happy" ? "happy" : "hop";
          brain.poseUntil = time + 2600;
          brain.nextWhim = time + 9000 + Math.random() * 6000;
        }
        brain.errand = null;
        return;
      }
      if (Math.hypot(target.x - pet.x, target.y - pet.y) < 0.12) {
        brain.path.shift();
        return;
      }
      this.stepPet(brain, target, WALK_SPEED * 0.7, dt);
      if (brain.stuck > 0.6) {
        brain.mode = "rest";
        brain.restSince = time;
        brain.nextWhim = time + 5000;
        brain.path = [];
        brain.errand = null;
        pet.pose = "idle";
      }
      return;
    }

    // Resting next to its owner.
    if (time < brain.poseUntil) return;
    pet.pose = brain.asleep ? "sleep" : "idle";
    if (time < brain.nextWhim) return;
    const rested = time - brain.restSince;
    if (rested > (brain.sleepy ? 9000 : 30000)) {
      brain.asleep = true;
      pet.pose = "sleep";
      brain.nextWhim = Infinity;
      return;
    }
    if (!brain.simple && this.room.id === POD_ROOM && !this.buildMode && Math.random() < 0.65 && this.startErrand(brain)) return;
    if (!this.reducedMotion) {
      pet.pose = Math.random() < 0.5 ? "happy" : "hop";
      brain.poseUntil = time + 1100;
    }
    brain.nextWhim = time + 5000 + Math.random() * 5000;
  }

  /** In a Home Pod, a resting Dooboo wanders over to its own bed, bowl or toys. */
  private startErrand(brain: PetBrain): boolean {
    const toys = this.layout.filter((item) => furnitureById(item.furnitureId)?.category === "dooboo");
    if (!toys.length) return false;
    const item = toys[Math.floor(Math.random() * toys.length)];
    const def = furnitureById(item.furnitureId);
    if (!def) return false;
    let goal: { x: number; y: number } | null = { x: item.x, y: item.y };
    if (!def.walkable) {
      goal = null;
      for (const [dx, dy] of [
        [0, 1],
        [1, 0],
        [-1, 0],
        [0, -1],
      ]) {
        if (!isBlockedCell(this.grid, item.x + dx, item.y + dy)) {
          goal = { x: item.x + dx, y: item.y + dy };
          break;
        }
      }
    }
    if (!goal) return false;
    const start = this.cellOf(brain.pet);
    const cells = start.x === goal.x && start.y === goal.y ? [] : findPath(this.grid, start, goal, 1500);
    if (!cells) return false;
    brain.path = cells.map((cell) => ({ x: cell.x + 0.5, y: cell.y + 0.5 }));
    brain.mode = "errand";
    brain.stuck = 0;
    brain.errand = item.furnitureId === "dooboo_bed" ? "sleep" : item.furnitureId === "dooboo_bowl" ? "happy" : "hop";
    return true;
  }

  // ---------------------------------------------------------------------------
  // Prompts and markers
  // ---------------------------------------------------------------------------

  private setPrompt(prompt: Prompt | null) {
    if ((prompt?.key ?? null) === (this.prompt?.key ?? null)) return;
    this.prompt = prompt;
    this.options.callbacks.onPrompt(prompt?.label ?? null);
    this.marker.clear();
    if (!prompt) return;
    // A visible outline on whatever the interact button will use.
    const centre = gridToScreen(prompt.x, prompt.y);
    const diamond = (dy: number) => [
      new Phaser.Math.Vector2(centre.x, centre.y - 7 + dy),
      new Phaser.Math.Vector2(centre.x + 14, centre.y + dy),
      new Phaser.Math.Vector2(centre.x, centre.y + 7 + dy),
      new Phaser.Math.Vector2(centre.x - 14, centre.y + dy),
    ];
    this.marker.lineStyle(1, 0x1a1036, 1).strokePoints(diamond(1), true);
    this.marker.lineStyle(1, 0xd4ff3a, 1).strokePoints(diamond(0), true);
  }

  private updatePrompt() {
    if (this.buildMode || this.transitioning) {
      this.setPrompt(null);
      return;
    }
    let best: Prompt | null = null;
    let bestDistance = Infinity;
    for (const thing of this.room.interactables) {
      const distance = Math.hypot(thing.x - this.player.x, thing.y - this.player.y);
      if (distance > (thing.radius ?? 1.2) || distance >= bestDistance) continue;
      bestDistance = distance;
      best = { key: `i:${thing.id}`, label: thing.prompt, x: thing.x, y: thing.y, interactable: thing };
    }
    if (!best && this.petBrain && this.dooboo) {
      const pet = this.petBrain.pet;
      if (Math.hypot(pet.x - this.player.x, pet.y - this.player.y) <= 1.5) {
        best = { key: "dooboo", label: `Say hi to ${this.dooboo.name}`, x: pet.x, y: pet.y, interactable: null };
      }
    }
    this.setPrompt(best);
  }

  private updateMarkers(time: number) {
    if (this.prompt) {
      if (this.prompt.key === "dooboo" && this.petBrain) {
        // The outline follows a moving Dooboo.
        const centre = gridToScreen(this.petBrain.pet.x, this.petBrain.pet.y);
        const origin = gridToScreen(this.prompt.x, this.prompt.y);
        this.marker.setPosition(Math.round(centre.x - origin.x), Math.round(centre.y - origin.y));
      } else {
        this.marker.setPosition(0, 0);
      }
      this.marker.setAlpha(this.reducedMotion ? 1 : 0.65 + 0.35 * Math.sin(time / 260));
    }

    const target = this.questStep && !this.buildMode ? QUEST_TARGETS[this.room.id]?.[this.questStep] : undefined;
    if (!target) {
      this.arrow.setVisible(false);
      return;
    }
    const at = gridToScreen(target.x, target.y);
    const bob = this.reducedMotion ? 0 : Math.round(Math.sin(time / 300) * 2);
    this.arrow.setVisible(true).setPosition(Math.round(at.x), Math.round(at.y) - target.lift + bob);
  }

  // ---------------------------------------------------------------------------
  // Build mode
  // ---------------------------------------------------------------------------

  private footprintPoints(x: number, y: number, w: number, d: number) {
    return [gridToScreen(x, y), gridToScreen(x + w, y), gridToScreen(x + w, y + d), gridToScreen(x, y + d)].map(
      (point) => new Phaser.Math.Vector2(point.x, point.y)
    );
  }

  private drawBuildOverlay() {
    this.buildOverlay.clear();
    if (!this.buildMode || this.room.id !== POD_ROOM) return;
    this.buildOverlay.lineStyle(1, 0xffffff, 0.22);
    for (let i = 0; i <= POD_W; i++) {
      const a = gridToScreen(i, 0);
      const b = gridToScreen(i, POD_D);
      this.buildOverlay.lineBetween(a.x, a.y, b.x, b.y);
    }
    for (let j = 0; j <= POD_D; j++) {
      const a = gridToScreen(0, j);
      const b = gridToScreen(POD_W, j);
      this.buildOverlay.lineBetween(a.x, a.y, b.x, b.y);
    }
    // The doorway has to stay clear.
    this.buildOverlay.fillStyle(0xff4f6a, 0.28);
    for (const cell of POD_RESERVED_CELLS) this.buildOverlay.fillPoints(this.footprintPoints(cell.x, cell.y, 1, 1), true);
  }

  private refreshSelection() {
    this.selection.clear();
    for (const group of this.objectGroups) for (const image of group.images) image.clearTint().setAlpha(1);
    if (!this.buildMode || !this.selectedId || this.room.id !== POD_ROOM) return;
    const item = this.layout.find((entry) => entry.id === this.selectedId);
    const def = item && furnitureById(item.furnitureId);
    if (!item || !def) return;
    const dragging = this.drag?.id === item.id ? this.drag : null;
    const foot = footprintOf(dragging ? { ...item, x: dragging.x, y: dragging.y } : item, def);
    const valid = dragging ? dragging.valid : true;
    const color = valid ? 0xd4ff3a : 0xff4f6a;
    const points = this.footprintPoints(foot.x, foot.y, foot.w, foot.d);
    this.selection.fillStyle(color, 0.3).fillPoints(points, true);
    this.selection.lineStyle(1, color, 1).strokePoints(points, true);
    const group = this.objectGroups.find((entry) => entry.itemId === item.id);
    if (group) {
      for (const image of group.images) {
        if (!valid) image.setTint(0xff7a8a);
        if (dragging) image.setAlpha(0.8);
      }
    }
  }

  private itemAtPoint(point: Point): PodItem | null {
    // Prefer what the pointer is visibly on, nearest the camera first.
    const sorted = [...this.layout].sort((a, b) => b.x + b.y - (a.x + a.y));
    for (const layer of ["object", "floor"] as const) {
      for (const item of sorted) {
        if (furnitureById(item.furnitureId)?.layer !== layer) continue;
        const sprite = modelSprite(item.furnitureId, item.rot);
        const origin = gridToScreen(item.x, item.y);
        const px = Math.floor(point.x - (origin.x - sprite.ox));
        const py = Math.floor(point.y - (origin.y - sprite.oy));
        if (sprite.buf.alphaAt(px, py) > 0) return item;
      }
    }
    return null;
  }

  private buildPointerDown(point: Point): boolean {
    const item = this.itemAtPoint(point);
    if (!item) return false;
    const grid = screenToGrid(point.x, point.y);
    const def = furnitureById(item.furnitureId);
    const foot = def ? footprintOf(item, def) : { x: item.x, y: item.y, w: 1, d: 1 };
    this.selectedId = item.id;
    this.drag = {
      id: item.id,
      dx: Phaser.Math.Clamp(Math.floor(grid.x) - item.x, 0, foot.w - 1),
      dy: Phaser.Math.Clamp(Math.floor(grid.y) - item.y, 0, foot.d - 1),
      x: item.x,
      y: item.y,
      fromX: item.x,
      fromY: item.y,
      valid: true,
    };
    this.path = [];
    this.options.callbacks.onBuildSelect(item.id);
    this.refreshSelection();
    return true;
  }

  // ---------------------------------------------------------------------------
  // Multiplayer
  // ---------------------------------------------------------------------------

  private selfMove(): PeerMove {
    const player = this.player;
    return {
      x: Math.round(player.x * 100) / 100,
      y: Math.round(player.y * 100) / 100,
      front: player.facing.front,
      left: player.facing.left,
      moving: player.moving,
    };
  }

  private setStatus(status: NetStatus) {
    this.netStatus = status;
    this.reportPeers();
  }

  private reportPeers() {
    let visible = 0;
    for (const peer of this.peers.values()) if (!this.hidden.has(peer.info.id)) visible++;
    this.options.callbacks.onPeers(visible, this.netStatus);
  }

  private joinRoom() {
    const transport = this.options.transport;
    transport?.leave();
    this.lastSentMove = null;
    if (!transport || !this.room.shared) {
      this.setStatus("solo");
      return;
    }
    const roomId = this.room.id;
    const live = () => this.room.id === roomId;
    this.setStatus("connecting");
    transport.join(roomId, this.self, this.selfMove(), {
      onStatus: (status) => {
        if (live()) this.setStatus(status);
      },
      onPeer: (info, at) => {
        if (live()) this.upsertPeer(info, at);
      },
      onLeave: (id) => {
        if (live()) this.removePeer(id);
      },
      onMove: (id, move) => {
        if (live()) this.movePeer(id, move);
      },
      onEmote: (id, emote) => {
        const peer = this.peers.get(id);
        if (!live() || !peer || this.time.now - peer.lastEmote < EMOTE_COOLDOWN_MS) return;
        peer.lastEmote = this.time.now;
        peer.ander.showEmote(emote, this.time.now);
      },
    });
  }

  /** Keep a reported position inside the room and off solid cells. */
  private acceptable(move: PeerMove | null): Point | null {
    if (!move) return null;
    const x = Phaser.Math.Clamp(move.x, BODY_R, this.grid.w - BODY_R);
    const y = Phaser.Math.Clamp(move.y, BODY_R, this.grid.h - BODY_R);
    return isBlockedCell(this.grid, Math.floor(x), Math.floor(y)) ? null : { x, y };
  }

  private upsertPeer(info: PeerInfo, at: PeerMove | null) {
    if (info.id === this.self.id) return;
    const existing = this.peers.get(info.id);
    if (!existing && this.peers.size >= MAX_PEERS) return;
    const spot = this.acceptable(at) ?? this.room.spawns.start ?? Object.values(this.room.spawns)[0];
    const style = this.labelStyle();

    if (existing) {
      existing.ander.setAppearance(info.appearance);
      existing.ander.setName(info.name);
      const hadPet = existing.info.dooboo;
      const samePet =
        hadPet && info.dooboo && hadPet.name === info.dooboo.name && JSON.stringify(hadPet.traits) === JSON.stringify(info.dooboo.traits);
      if (!samePet) {
        existing.brain?.pet.destroy();
        existing.brain = info.dooboo ? this.makeBrain(new Pet(this, info.dooboo.traits, info.dooboo.name, style), true, false) : null;
        if (existing.brain) this.placePetNear(existing.brain, existing.ander);
      }
      existing.info = info;
      existing.ander.setPad(info.pad);
    } else {
      const ander = new Ander(this, info.appearance, info.name, "#ffffff", style);
      ander.x = spot.x;
      ander.y = spot.y;
      if (at) ander.facing = { front: at.front, left: at.left };
      ander.padStill = this.reducedMotion;
      ander.setPad(info.pad);
      const brain = info.dooboo ? this.makeBrain(new Pet(this, info.dooboo.traits, info.dooboo.name, style), true, false) : null;
      if (brain) this.placePetNear(brain, ander);
      this.peers.set(info.id, { info, ander, brain, tx: spot.x, ty: spot.y, lastEmote: 0 });
    }
    this.applyHidden();
    this.reportPeers();
  }

  private removePeer(id: string) {
    const peer = this.peers.get(id);
    if (!peer) return;
    peer.ander.destroy();
    peer.brain?.pet.destroy();
    this.peers.delete(id);
    this.reportPeers();
  }

  private movePeer(id: string, move: PeerMove) {
    const peer = this.peers.get(id);
    const spot = this.acceptable(move);
    if (!peer || !spot) return;
    peer.tx = spot.x;
    peer.ty = spot.y;
    if (!move.moving) peer.ander.facing = { front: move.front, left: move.left };
  }

  private applyHidden() {
    for (const peer of this.peers.values()) {
      const shown = !this.hidden.has(peer.info.id);
      peer.ander.setShown(shown);
      peer.brain?.pet.setShown(shown);
    }
  }

  private updatePeers(dt: number, time: number) {
    for (const peer of this.peers.values()) {
      const ander = peer.ander;
      const dx = peer.tx - ander.x;
      const dy = peer.ty - ander.y;
      const distance = Math.hypot(dx, dy);
      if (distance > 6) {
        ander.x = peer.tx;
        ander.y = peer.ty;
        ander.moving = false;
      } else if (distance > 0.02) {
        // Faster than a walk so a peer catches up to where it really is, but never a teleport.
        const step = Math.min(distance, WALK_SPEED * (distance > 1.5 ? 1.8 : 1.1) * dt);
        ander.x += (dx / distance) * step;
        ander.y += (dy / distance) * step;
        ander.facing = facingFromVelocity(dx, dy, ander.facing);
        ander.moving = true;
      } else {
        ander.moving = false;
      }
      ander.update(time);
      if (peer.brain) {
        this.updatePet(peer.brain, ander, dt, time);
        peer.brain.pet.update(time, ander);
      }
    }
  }

  private sendPosition(time: number) {
    const transport = this.options.transport;
    if (!transport || !this.room.shared || this.netStatus !== "online" || this.transitioning) return;
    if (time - this.lastSent < SEND_EVERY_MS) return;
    const move = this.selfMove();
    const last = this.lastSentMove;
    if (last && last.x === move.x && last.y === move.y && last.moving === move.moving && last.front === move.front && last.left === move.left) return;
    this.lastSent = time;
    this.lastSentMove = move;
    transport.sendMove(move);
  }

  // ---------------------------------------------------------------------------
  // Controls for the React shell
  // ---------------------------------------------------------------------------

  get roomId(): string {
    return this.room?.id ?? START_ROOM;
  }

  get playerCell(): Point {
    return this.cellOf(this.player);
  }

  setInputEnabled(enabled: boolean) {
    this.inputEnabled = enabled;
    if (!enabled) {
      this.keys.clear();
      this.joystick = { x: 0, y: 0 };
      this.path = [];
      this.pendingInteract = null;
      if (this.drag) {
        this.drag = null;
        this.rebuildObjects();
        this.refreshSelection();
      }
    }
  }

  setJoystick(x: number, y: number) {
    this.joystick = { x, y };
  }

  /** Use whatever the prompt is pointing at. */
  interact() {
    if (!this.inputEnabled || this.transitioning || !this.prompt) return;
    if (this.prompt.interactable) this.use(this.prompt.interactable);
    else this.options.callbacks.onDooboo();
  }

  emote(id: EmoteId) {
    const now = this.time.now;
    if (now - this.lastEmote < EMOTE_COOLDOWN_MS) return;
    this.lastEmote = now;
    this.player.showEmote(id, now);
    if (this.room.shared && this.netStatus === "online") this.options.transport?.sendEmote(id);
  }

  /** Tell peers about a change to how we look, without flooding the channel. */
  private announce() {
    if (this.infoTimer) return;
    const wait = Math.max(0, INFO_EVERY_MS - (performance.now() - this.lastInfoAt));
    this.infoTimer = setTimeout(() => {
      this.infoTimer = null;
      this.lastInfoAt = performance.now();
      if (this.room?.shared) this.options.transport?.setInfo(this.self);
    }, wait);
  }

  /**
   * Take out or put away the Drop Pad. The player stands still holding it and
   * peers see its projection; the room, the connection and everyone else carry on.
   */
  setDropPad(open: boolean) {
    if (this.self.pad === open) return;
    this.self = { ...this.self, pad: open };
    this.player.setPad(open);
    if (open) {
      this.player.moving = false;
      this.player.facing = { front: true, left: this.player.facing.left };
    }
    this.announce();
  }

  /** Screen pixels the open Drop Pad covers on the right and at the bottom. */
  setFocusInsets(right: number, bottom: number) {
    this.focusGoal.right = Math.max(0, Math.round(right));
    this.focusGoal.bottom = Math.max(0, Math.round(bottom));
  }

  setSelf(self: PeerInfo) {
    this.self = self;
    this.player.setAppearance(self.appearance);
    this.player.setName(self.name);
    if (this.room.shared) this.options.transport?.setInfo(self);
  }

  setAppearance(appearance: Appearance) {
    this.setSelf({ ...this.self, appearance });
  }

  setDooboo(dooboo: Dooboo | null) {
    const previous = this.dooboo;
    this.dooboo = dooboo;
    const sameLook = previous && dooboo && previous.name === dooboo.name && JSON.stringify(previous.traits) === JSON.stringify(dooboo.traits);
    if (!sameLook) {
      this.petBrain?.pet.destroy();
      this.petBrain = null;
      if (dooboo) {
        this.petBrain = this.makeBrain(new Pet(this, dooboo.traits, dooboo.name, this.labelStyle()), false, false);
        // A newly adopted Dooboo hops over from its nest when the player is standing by it.
        const nest = previous ? undefined : this.room?.displayDooboos?.find((entry) => entry.variety === dooboo.traits.variety);
        if (nest && Math.hypot(nest.x - this.player.x, nest.y - this.player.y) < 4) {
          this.petBrain.pet.x = nest.x;
          this.petBrain.pet.y = nest.y;
        } else if (this.room) this.placePetNear(this.petBrain, this.player);
      }
      this.setSelf({ ...this.self, dooboo: dooboo ? { name: dooboo.name, traits: dooboo.traits } : null });
    }
    if (this.petBrain && dooboo) this.petBrain.sleepy = doobooMood(dooboo.lastCaredAt) === "sleepy";
  }

  /** The Dooboo's reaction to being petted, played with or given a treat. */
  petReact(kind: "pet" | "play" | "treat") {
    const brain = this.petBrain;
    if (!brain) return;
    const now = this.time.now;
    brain.mode = "rest";
    brain.asleep = false;
    brain.sleepy = false;
    brain.path = [];
    brain.errand = null;
    brain.restSince = now;
    brain.pet.pose = kind === "play" ? "hop" : "happy";
    brain.poseUntil = now + (kind === "play" ? 2400 : 1600);
    brain.nextWhim = now + 8000;

    const at = gridToScreen(brain.pet.x, brain.pet.y);
    const count = this.reducedMotion ? 1 : 3;
    for (let i = 0; i < count; i++) {
      const heart = this.add
        .image(Math.round(at.x) + (i - 1) * 7, Math.round(at.y) - 22, "az-heart")
        .setDepth(DEPTH_OVERLAY + 3);
      if (this.reducedMotion) {
        this.time.delayedCall(1200, () => heart.destroy());
      } else {
        this.tweens.add({
          targets: heart,
          y: heart.y - 16,
          alpha: 0,
          delay: i * 140,
          duration: 900,
          onComplete: () => heart.destroy(),
        });
      }
    }
  }

  setPodLayout(layout: PodLayout) {
    this.layout = layout;
    if (this.selectedId && !layout.some((item) => item.id === this.selectedId)) this.selectedId = null;
    if (this.room?.id !== POD_ROOM) return;
    this.drag = null;
    this.room = getRoom(POD_ROOM, layout);
    this.grid = roomWalkGrid(this.room);
    this.rebuildObjects();
    this.unstick();
    this.refreshSelection();
  }

  setBuildMode(on: boolean) {
    this.buildMode = on;
    this.drag = null;
    this.pan = null;
    this.buildFocus = on ? { x: this.followTarget.x, y: this.followTarget.y } : null;
    if (!on) this.selectedId = null;
    this.path = [];
    this.drawBuildOverlay();
    this.refreshSelection();
  }

  selectItem(id: string | null) {
    this.selectedId = id;
    if (id && !this.drag) this.revealItem(id);
    this.refreshSelection();
  }

  setQuestStep(step: string | null) {
    this.questStep = step;
  }

  setReducedMotion(reduced: boolean) {
    this.reducedMotion = reduced;
    this.player.padStill = reduced;
    for (const peer of this.peers.values()) peer.ander.padStill = reduced;
    if (this.room) this.layoutCamera(false);
  }

  setTextScale(scale: number) {
    this.textScale = scale;
    this.restyleLabels();
  }

  setHiddenPeers(ids: string[]) {
    this.hidden = new Set(ids);
    this.applyHidden();
    this.reportPeers();
  }

  /** Keep the player clear of UI that covers the bottom of the screen. */
  setBottomInset(pixels: number) {
    const inset = Math.max(0, Math.round(pixels));
    if (inset === this.insetBottom) return;
    this.insetBottom = inset;
    if (this.room) this.layoutCamera(true);
  }

  goTo(roomId: string, spawnId: string) {
    this.changeRoom(roomId, spawnId);
  }
}
