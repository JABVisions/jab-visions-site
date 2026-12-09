import * as Phaser from "phaser";
import {
  AVATAR_ANCHOR,
  AVATAR_FRAME_COUNT,
  AVATAR_FRAME_H,
  AVATAR_FRAME_W,
  AVATAR_FRAMES,
  renderAvatarSheet,
} from "../art/avatarArt";
import {
  DOOBOO_ANCHOR,
  DOOBOO_FRAME_COUNT,
  DOOBOO_FRAME_H,
  DOOBOO_FRAME_W,
  DOOBOO_FRAMES,
  renderDoobooSheet,
} from "../art/doobooArt";
import {
  BUBBLE_H,
  BUBBLE_W,
  PAD_DEVICE_H,
  PAD_DEVICE_W,
  PAD_HOLO_FRAMES,
  PAD_HOLO_H,
  PAD_HOLO_W,
  renderEmoteBubble,
  renderPadDevice,
  renderPadHoloSheet,
  renderShadow,
} from "../art/fxArt";
import type { PixelBuf } from "../art/pixel";
import { appearanceKey, type Appearance } from "../avatar";
import { doobooTraitsKey, type DoobooTraits } from "../dooboo";
import { EMOTE_SHOW_MS, type EmoteId } from "../emotes";
import { gridToScreen, type Facing } from "../iso";

/** Labels, bubbles and markers draw above the whole world. */
export const DEPTH_OVERLAY = 90000;

export function ensureTexture(scene: Phaser.Scene, key: string, buf: PixelBuf): Phaser.Textures.Texture {
  if (scene.textures.exists(key)) return scene.textures.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = buf.w;
  canvas.height = buf.h;
  const context = canvas.getContext("2d");
  if (context) {
    const image = context.createImageData(buf.w, buf.h);
    image.data.set(buf.data);
    context.putImageData(image, 0, 0);
  }
  return scene.textures.addCanvas(key, canvas) ?? scene.textures.get(key);
}

export function ensureFrame(texture: Phaser.Textures.Texture, name: string, x: number, y: number, w: number, h: number): string {
  if (!texture.has(name)) texture.add(name, 0, x, y, w, h);
  return name;
}

function ensureSheet(scene: Phaser.Scene, key: string, render: () => PixelBuf, frameW: number, frameH: number, count: number): string {
  if (!scene.textures.exists(key)) {
    const texture = ensureTexture(scene, key, render());
    for (let i = 0; i < count; i++) ensureFrame(texture, `f${i}`, i * frameW, 0, frameW, frameH);
  }
  return key;
}

export function avatarTexture(scene: Phaser.Scene, appearance: Appearance): string {
  return ensureSheet(
    scene,
    `az-ander:${appearanceKey(appearance)}`,
    () => renderAvatarSheet(appearance),
    AVATAR_FRAME_W,
    AVATAR_FRAME_H,
    AVATAR_FRAME_COUNT
  );
}

export function doobooTexture(scene: Phaser.Scene, traits: DoobooTraits): string {
  return ensureSheet(
    scene,
    `az-dooboo:${doobooTraitsKey(traits)}`,
    () => renderDoobooSheet(traits),
    DOOBOO_FRAME_W,
    DOOBOO_FRAME_H,
    DOOBOO_FRAME_COUNT
  );
}

export type LabelStyle = { fontFamily: string; zoom: number; textScale: number };

/** Labels are drawn at real screen pixels and scaled down, so the pixel font stays crisp at any zoom. */
function labelPx(style: LabelStyle): number {
  return Math.round(20 * style.textScale);
}

function makeLabel(scene: Phaser.Scene, text: string, color: string, style: LabelStyle): Phaser.GameObjects.Text {
  return scene.add
    .text(0, 0, text, {
      fontFamily: style.fontFamily,
      fontSize: `${labelPx(style)}px`,
      color,
      stroke: "#1a1036",
      strokeThickness: 4,
    })
    .setOrigin(0.5, 1)
    .setScale(1 / style.zoom)
    .setDepth(DEPTH_OVERLAY);
}

function pickFrame(frames: readonly number[], time: number, fps: number): number {
  return frames[Math.floor((time / 1000) * fps) % frames.length];
}

/** A drawn Ander: the local player, another player, or an NPC. */
export class Ander {
  x = 0;
  y = 0;
  facing: Facing = { front: true, left: false };
  moving = false;
  private waveUntil = 0;
  private bubbleUntil = 0;
  private bubble: Phaser.GameObjects.Image | null = null;
  private readonly sprite: Phaser.GameObjects.Image;
  private readonly shadow: Phaser.GameObjects.Image;
  private label: Phaser.GameObjects.Text | null = null;
  private shown = true;
  private padDevice: Phaser.GameObjects.Image | null = null;
  private padHolo: Phaser.GameObjects.Image | null = null;
  /** Reduced motion holds the projection still. */
  padStill = false;

  constructor(private readonly scene: Phaser.Scene, appearance: Appearance, name: string | null, labelColor: string, style: LabelStyle) {
    ensureTexture(scene, "az-shadow:16", renderShadow(16));
    this.shadow = scene.add.image(0, 0, "az-shadow:16").setOrigin(0.5, 0.5);
    this.sprite = scene.add.image(0, 0, avatarTexture(scene, appearance), "f0").setOrigin(0, 0);
    if (name) this.label = makeLabel(scene, name, labelColor, style);
  }

  setAppearance(appearance: Appearance) {
    this.sprite.setTexture(avatarTexture(this.scene, appearance), "f0");
  }

  setName(name: string) {
    this.label?.setText(name);
  }

  setLabelStyle(style: LabelStyle) {
    this.label?.setFontSize(labelPx(style)).setScale(1 / style.zoom);
  }

  setShown(shown: boolean) {
    this.shown = shown;
    this.sprite.setVisible(shown);
    this.shadow.setVisible(shown);
    this.label?.setVisible(shown);
    this.bubble?.setVisible(shown);
    this.padDevice?.setVisible(shown);
    this.padHolo?.setVisible(shown);
  }

  /** Hold a Drop Pad, with its projection overhead, or put it away. */
  setPad(open: boolean) {
    if (open === Boolean(this.padHolo)) return;
    if (!open) {
      this.padDevice?.destroy();
      this.padHolo?.destroy();
      this.padDevice = null;
      this.padHolo = null;
      return;
    }
    ensureTexture(this.scene, "az-pad-device", renderPadDevice());
    ensureSheet(this.scene, "az-pad-holo", renderPadHoloSheet, PAD_HOLO_W, PAD_HOLO_H, PAD_HOLO_FRAMES);
    this.padDevice = this.scene.add.image(0, 0, "az-pad-device").setOrigin(0, 0).setVisible(this.shown);
    this.padHolo = this.scene.add
      .image(0, 0, "az-pad-holo", "f0")
      .setOrigin(0, 0)
      .setDepth(DEPTH_OVERLAY + 1)
      .setVisible(this.shown);
  }

  get padOpen() {
    return Boolean(this.padHolo);
  }

  get isShown() {
    return this.shown;
  }

  /** True when a world-space point lands on this Ander's sprite. */
  hit(worldX: number, worldY: number): boolean {
    if (!this.shown) return false;
    const at = gridToScreen(this.x, this.y);
    return Math.abs(worldX - at.x) <= 9 && worldY <= at.y + 3 && worldY >= at.y - AVATAR_FRAME_H;
  }

  showEmote(id: EmoteId, time: number) {
    ensureTexture(this.scene, `az-bubble:${id}`, renderEmoteBubble(id));
    this.bubble?.destroy();
    this.bubble = this.scene.add.image(0, 0, `az-bubble:${id}`).setOrigin(0, 0).setDepth(DEPTH_OVERLAY + 1).setVisible(this.shown);
    this.bubbleUntil = time + EMOTE_SHOW_MS;
    if (id === "wave") this.waveUntil = time + 1400;
  }

  update(time: number) {
    const at = gridToScreen(this.x, this.y);
    const sx = Math.round(at.x);
    const sy = Math.round(at.y);
    const waving = time < this.waveUntil && !this.moving;
    const front = waving || this.facing.front;
    let frame: number;
    if (waving) frame = pickFrame(AVATAR_FRAMES.frontWave, time, 5);
    else if (this.moving) frame = pickFrame(front ? AVATAR_FRAMES.frontWalk : AVATAR_FRAMES.backWalk, time, 8);
    else frame = pickFrame(front ? AVATAR_FRAMES.frontIdle : AVATAR_FRAMES.backIdle, time, 2);

    const depth = this.x + this.y;
    this.sprite
      .setFrame(`f${frame}`)
      .setFlipX(this.facing.left)
      .setPosition(sx - AVATAR_ANCHOR.x, sy - AVATAR_ANCHOR.y)
      .setDepth(depth);
    this.shadow.setPosition(sx, sy).setDepth(depth - 0.01);
    this.label?.setPosition(sx, sy - AVATAR_FRAME_H + 1);
    if (this.padDevice && this.padHolo) {
      // The device is held at the chest, so it only shows from the front.
      this.padDevice
        .setPosition(sx - Math.floor(PAD_DEVICE_W / 2) - 1, sy - AVATAR_ANCHOR.y + 20)
        .setDepth(depth + 0.001)
        .setVisible(this.shown && front && !this.moving);
      const bob = this.padStill ? 0 : Math.round(Math.sin(time / 420));
      const labelLift = this.label ? Math.ceil(this.label.displayHeight) - 2 : 0;
      this.padHolo
        .setFrame(`f${this.padStill ? 0 : Math.floor(time / 260) % PAD_HOLO_FRAMES}`)
        .setPosition(sx - Math.floor(PAD_HOLO_W / 2), sy - AVATAR_FRAME_H - PAD_HOLO_H - labelLift + bob)
        // An emote bubble takes the same spot for a moment.
        .setVisible(this.shown && !this.bubble);
    }
    if (this.bubble) {
      if (time >= this.bubbleUntil) {
        this.bubble.destroy();
        this.bubble = null;
      } else {
        this.bubble.setPosition(sx - Math.floor(BUBBLE_W / 2), sy - AVATAR_FRAME_H - BUBBLE_H - (this.label ? Math.ceil(this.label.displayHeight) - 2 : 0));
      }
    }
  }

  /** The name tag's box in world pixels, so a Dooboo's tag can stack above it instead of covering it. */
  labelBox(): { left: number; right: number; top: number; bottom: number } | null {
    const label = this.label;
    if (!label || !this.shown) return null;
    const half = label.displayWidth / 2;
    return { left: label.x - half, right: label.x + half, top: label.y - label.displayHeight, bottom: label.y };
  }

  destroy() {
    this.sprite.destroy();
    this.shadow.destroy();
    this.label?.destroy();
    this.bubble?.destroy();
    this.padDevice?.destroy();
    this.padHolo?.destroy();
  }
}

export type PetPose = "idle" | "hop" | "sleep" | "happy";

/** A drawn Dooboo. Movement is decided by the scene; this only draws the pose it is given. */
export class Pet {
  x = 0;
  y = 0;
  facing: Facing = { front: true, left: false };
  pose: PetPose = "idle";
  private readonly sprite: Phaser.GameObjects.Image;
  private readonly shadow: Phaser.GameObjects.Image;
  private label: Phaser.GameObjects.Text | null = null;
  private shown = true;

  constructor(private readonly scene: Phaser.Scene, traits: DoobooTraits, name: string | null, style: LabelStyle) {
    ensureTexture(scene, "az-shadow:12", renderShadow(12));
    this.shadow = scene.add.image(0, 0, "az-shadow:12").setOrigin(0.5, 0.5);
    this.sprite = scene.add.image(0, 0, doobooTexture(scene, traits), "f0").setOrigin(0, 0);
    if (name) this.label = makeLabel(scene, name, "#ffd6f5", style);
  }

  setLabelStyle(style: LabelStyle) {
    this.label?.setFontSize(labelPx(style)).setScale(1 / style.zoom);
  }

  setShown(shown: boolean) {
    this.shown = shown;
    this.sprite.setVisible(shown);
    this.shadow.setVisible(shown);
    this.label?.setVisible(shown);
  }

  hit(worldX: number, worldY: number): boolean {
    if (!this.shown) return false;
    const at = gridToScreen(this.x, this.y);
    return Math.abs(worldX - at.x) <= 9 && worldY <= at.y + 3 && worldY >= at.y - DOOBOO_FRAME_H;
  }

  update(time: number, owner?: Ander) {
    const at = gridToScreen(this.x, this.y);
    const sx = Math.round(at.x);
    const sy = Math.round(at.y);
    const front = this.facing.front;
    let frame: number;
    let lift = 0;
    if (this.pose === "sleep") frame = DOOBOO_FRAMES.sleep[0];
    else if (this.pose === "happy") {
      frame = DOOBOO_FRAMES.happy[0];
      lift = Math.floor((time / 1000) * 6) % 2 === 0 ? 2 : 0;
    } else if (this.pose === "hop") frame = pickFrame(front ? DOOBOO_FRAMES.frontHop : DOOBOO_FRAMES.backHop, time, 7);
    else frame = pickFrame(front ? DOOBOO_FRAMES.frontIdle : DOOBOO_FRAMES.backIdle, time, 2);

    const depth = this.x + this.y;
    this.sprite
      .setFrame(`f${frame}`)
      .setFlipX(this.facing.left)
      .setPosition(sx - DOOBOO_ANCHOR.x, sy - DOOBOO_ANCHOR.y - lift)
      .setDepth(depth);
    this.shadow.setPosition(sx, sy).setDepth(depth - 0.01);
    const label = this.label;
    if (!label) return;
    let labelY = sy - DOOBOO_FRAME_H + 2;
    const box = owner?.labelBox();
    if (box) {
      const half = label.displayWidth / 2;
      const overlapsX = sx + half > box.left && sx - half < box.right;
      const overlapsY = labelY > box.top && labelY - label.displayHeight < box.bottom;
      if (overlapsX && overlapsY) labelY = Math.round(box.top) + 1;
    }
    label.setPosition(sx, labelY);
  }

  destroy() {
    this.sprite.destroy();
    this.shadow.destroy();
    this.label?.destroy();
  }
}
