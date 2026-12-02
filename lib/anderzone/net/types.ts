import { normalizeAppearance, type Appearance } from "../avatar";
import { cleanDoobooName, normalizeDoobooTraits, type DoobooTraits } from "../dooboo";
import { isEmoteId, type EmoteId } from "../emotes";

/**
 * Presence for shared rooms. The transport only relays what other clients
 * say about themselves, so everything arriving here is treated as untrusted:
 * it is cosmetic, it is sanitised before use, and nothing a peer sends can
 * change saved data. An authoritative room server is the planned next step.
 */

export type PeerDooboo = { name: string; traits: DoobooTraits };

export type PeerInfo = {
  /** Stable id for the session: the Board user id, or a random id for a local guest. */
  id: string;
  name: string;
  /** Board username for the profile link, when known. */
  username: string | null;
  appearance: Appearance;
  dooboo: PeerDooboo | null;
  /** True while the player has their Drop Pad open, so others can see they are busy. */
  pad: boolean;
};

export type PeerMove = {
  x: number;
  y: number;
  front: boolean;
  left: boolean;
  moving: boolean;
};

export type ZoneHandlers = {
  /** A peer appeared, or their look changed. */
  onPeer(info: PeerInfo, at: PeerMove | null): void;
  onLeave(id: string): void;
  onMove(id: string, move: PeerMove): void;
  onEmote(id: string, emote: EmoteId): void;
  /** Connection state changed. */
  onStatus?(status: "connecting" | "online" | "offline"): void;
};

export interface ZoneTransport {
  readonly kind: "supabase" | "local";
  join(room: string, self: PeerInfo, at: PeerMove, handlers: ZoneHandlers): void;
  /** Tell peers our look or Dooboo changed. */
  setInfo(self: PeerInfo): void;
  sendMove(move: PeerMove): void;
  sendEmote(emote: EmoteId): void;
  leave(): void;
}

export const PEER_NAME_MAX = 24;
export const MAX_PEERS = 40;

export function cleanPeerName(raw: unknown, fallback = "Ander"): string {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .trim()
    .slice(0, PEER_NAME_MAX)
    .trim();
  return cleaned || fallback;
}

export function cleanUsername(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().replace(/^@+/, "");
  return /^[A-Za-z0-9_.-]{1,40}$/.test(cleaned) ? cleaned : null;
}

export function sanitizePeerDooboo(raw: unknown): PeerDooboo | null {
  if (!raw || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;
  const name = typeof source.name === "string" ? cleanDoobooName(source.name) : null;
  if (!name) return null;
  return { name, traits: normalizeDoobooTraits(source.traits) };
}

export function sanitizePeerInfo(raw: unknown, id: string): PeerInfo {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    id,
    name: cleanPeerName(source.name),
    username: cleanUsername(source.username),
    appearance: normalizeAppearance(source.appearance),
    dooboo: sanitizePeerDooboo(source.dooboo),
    pad: source.pad === true,
  };
}

/** Returns null for anything that is not a finite position. Callers clamp it to the room. */
export function sanitizeMove(raw: unknown): PeerMove | null {
  if (!raw || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;
  const x = source.x;
  const y = source.y;
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (Math.abs(x) > 1000 || Math.abs(y) > 1000) return null;
  return { x, y, front: source.front !== false, left: source.left === true, moving: source.moving === true };
}

export function sanitizeEmote(raw: unknown): EmoteId | null {
  return isEmoteId(raw) ? raw : null;
}

export function isPeerId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value);
}
