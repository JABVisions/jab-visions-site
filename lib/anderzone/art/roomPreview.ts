import { gridToScreen } from "../iso";
import { starterLayout } from "../pod";
import { composePieces, roomPieces, type DrawPiece } from "../roomRender";
import { getRoom } from "../rooms";
import { AVATAR_ANCHOR, AVATAR_FRAME_H, AVATAR_FRAME_W, renderAvatarPortrait } from "./avatarArt";
import { DOOBOO_ANCHOR, DOOBOO_FRAME_H, DOOBOO_FRAME_W, renderDoobooPortrait } from "./doobooArt";
import type { PixelBuf } from "./pixel";

/** Whole-room still used by scripts/anderzone-art-preview.cjs to check layouts without a browser. */
export function previewRoom(id: string): PixelBuf {
  const room = getRoom(id, starterLayout());
  const pieces: DrawPiece[] = roomPieces(room);
  const stand = (buf: PixelBuf, w: number, h: number, anchor: { x: number; y: number }, gx: number, gy: number) => {
    const at = gridToScreen(gx, gy);
    pieces.push({
      texture: "",
      buf,
      sx: 0,
      sy: 0,
      sw: w,
      sh: h,
      x: Math.round(at.x) - anchor.x,
      y: Math.round(at.y) - anchor.y,
      depth: gx + gy,
      object: -1,
    });
  };
  for (const npc of room.npcs) {
    stand(renderAvatarPortrait(npc.appearance), AVATAR_FRAME_W, AVATAR_FRAME_H, AVATAR_ANCHOR, npc.x, npc.y);
  }
  for (const dooboo of room.displayDooboos ?? []) {
    stand(renderDoobooPortrait(dooboo), DOOBOO_FRAME_W, DOOBOO_FRAME_H, DOOBOO_ANCHOR, dooboo.x, dooboo.y);
  }
  for (const spawn of Object.values(room.spawns)) {
    stand(renderAvatarPortrait(room.npcs[0]?.appearance ?? { ...DEFAULT_LOOK }), AVATAR_FRAME_W, AVATAR_FRAME_H, AVATAR_ANCHOR, spawn.x, spawn.y);
  }
  return composePieces(pieces).buf;
}

const DEFAULT_LOOK = {
  skin: "honey",
  hair: "short",
  hairColor: "ink",
  eyes: "classic",
  top: "tee",
  topColor: "cyan",
  bottom: "pants",
  bottomColor: "ink",
  shoeColor: "white",
  hat: "none",
  hatColor: "pink",
  accessory: "none",
  accessoryColor: "pink",
  signal: "signal",
};
