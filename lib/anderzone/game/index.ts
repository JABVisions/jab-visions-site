import * as Phaser from "phaser";
import { WorldScene, type WorldOptions } from "./WorldScene";

export type World = {
  scene: WorldScene;
  destroy(): void;
};

/**
 * Boot Phaser into a container. This module pulls in the whole engine, so it
 * is only ever loaded with a dynamic import once a player enters the world.
 */
export function createWorld(parent: HTMLElement, options: WorldOptions): World {
  const scene = new WorldScene(options);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: "#120b2e",
    pixelArt: true,
    banner: false,
    disableContextMenu: true,
    audio: { noAudio: true },
    input: { activePointers: 2 },
    scale: {
      mode: Phaser.Scale.RESIZE,
      width: Math.max(1, parent.clientWidth),
      height: Math.max(1, parent.clientHeight),
    },
    scene,
  });
  return {
    scene,
    destroy() {
      game.destroy(true);
    },
  };
}

export { WorldScene } from "./WorldScene";
export type { NetStatus, WorldCallbacks, WorldOptions } from "./WorldScene";
