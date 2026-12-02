import type { EmoteId } from "../emotes";
import {
  isPeerId,
  sanitizeEmote,
  sanitizeMove,
  sanitizePeerInfo,
  type PeerInfo,
  type PeerMove,
  type ZoneHandlers,
  type ZoneTransport,
} from "./types";

type Message =
  | { t: "hello"; id: string; info: unknown; at: unknown }
  | { t: "info"; id: string; info: unknown; at: unknown }
  | { t: "move"; id: string; move: unknown }
  | { t: "emote"; id: string; emote: unknown }
  | { t: "bye"; id: string };

const HEARTBEAT_MS = 2000;
const TIMEOUT_MS = 6500;

/**
 * Presence between tabs of one browser, over BroadcastChannel. It needs no
 * server, so two windows can be tested side by side in local development
 * where Supabase is not configured.
 */
export class LocalTransport implements ZoneTransport {
  readonly kind = "local" as const;
  private channel: BroadcastChannel | null = null;
  private self: PeerInfo | null = null;
  private at: PeerMove | null = null;
  private handlers: ZoneHandlers | null = null;
  private readonly lastSeen = new Map<string, number>();
  private timer: ReturnType<typeof setInterval> | null = null;

  join(room: string, self: PeerInfo, at: PeerMove, handlers: ZoneHandlers) {
    this.leave();
    if (typeof BroadcastChannel === "undefined") {
      handlers.onStatus?.("offline");
      return;
    }
    this.self = self;
    this.at = at;
    this.handlers = handlers;
    this.channel = new BroadcastChannel(`anderzone:${room}`);
    this.channel.onmessage = (event) => this.receive(event.data as Message);
    this.post({ t: "hello", id: self.id, info: self, at });
    this.timer = setInterval(() => this.beat(), HEARTBEAT_MS);
    handlers.onStatus?.("online");
  }

  private post(message: Message) {
    try {
      this.channel?.postMessage(message);
    } catch {
      // A closed channel only means we have already left.
    }
  }

  private beat() {
    if (!this.self || !this.at) return;
    this.post({ t: "info", id: this.self.id, info: this.self, at: this.at });
    const now = Date.now();
    for (const [id, seen] of this.lastSeen) {
      if (now - seen > TIMEOUT_MS) {
        this.lastSeen.delete(id);
        this.handlers?.onLeave(id);
      }
    }
  }

  private receive(message: Message) {
    if (!message || !this.self || !this.handlers || !isPeerId(message.id) || message.id === this.self.id) return;
    const known = this.lastSeen.has(message.id);
    if (message.t === "bye") {
      if (known) {
        this.lastSeen.delete(message.id);
        this.handlers.onLeave(message.id);
      }
      return;
    }
    if (message.t === "hello" || message.t === "info") {
      this.lastSeen.set(message.id, Date.now());
      this.handlers.onPeer(sanitizePeerInfo(message.info, message.id), known ? null : sanitizeMove(message.at));
      // Answer a newcomer so they see us without waiting for the next heartbeat.
      if (message.t === "hello" && this.at) this.post({ t: "info", id: this.self.id, info: this.self, at: this.at });
      return;
    }
    if (!known) return;
    this.lastSeen.set(message.id, Date.now());
    if (message.t === "move") {
      const move = sanitizeMove(message.move);
      if (move) this.handlers.onMove(message.id, move);
    } else if (message.t === "emote") {
      const emote = sanitizeEmote(message.emote);
      if (emote) this.handlers.onEmote(message.id, emote);
    }
  }

  setInfo(self: PeerInfo) {
    this.self = self;
    if (this.at) this.post({ t: "info", id: self.id, info: self, at: this.at });
  }

  sendMove(move: PeerMove) {
    this.at = move;
    if (this.self) this.post({ t: "move", id: this.self.id, move });
  }

  sendEmote(emote: EmoteId) {
    if (this.self) this.post({ t: "emote", id: this.self.id, emote });
  }

  leave() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.channel && this.self) this.post({ t: "bye", id: this.self.id });
    this.channel?.close();
    this.channel = null;
    this.handlers = null;
    this.lastSeen.clear();
  }
}
