import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import type { EmoteId } from "../emotes";
import {
  cleanPeerName,
  cleanUsername,
  isPeerId,
  sanitizeEmote,
  sanitizeMove,
  sanitizePeerInfo,
  type PeerInfo,
  type PeerMove,
  type ZoneHandlers,
  type ZoneTransport,
} from "./types";

type Identity = { name: string; username: string | null };

/**
 * Presence over Supabase Realtime: who is in the room comes from channel
 * presence, movement and emotes are broadcast.
 *
 * Display names are looked up from Board profiles by user id rather than
 * taken from what a peer broadcasts, so a peer cannot label itself with
 * arbitrary text. This is still a relay, not an authority: a modified client
 * could announce another account's id. Everything sent here is cosmetic.
 */
export class SupabaseTransport implements ZoneTransport {
  readonly kind = "supabase" as const;
  private channel: RealtimeChannel | null = null;
  private self: PeerInfo | null = null;
  private at: PeerMove | null = null;
  private handlers: ZoneHandlers | null = null;
  private readonly present = new Set<string>();
  private readonly identities = new Map<string, Promise<Identity | null>>();
  private generation = 0;

  constructor(private readonly client: SupabaseClient) {}

  join(room: string, self: PeerInfo, at: PeerMove, handlers: ZoneHandlers) {
    this.leave();
    const generation = ++this.generation;
    this.self = self;
    this.at = at;
    this.handlers = handlers;
    handlers.onStatus?.("connecting");

    const channel = this.client.channel(`anderzone:${room}`, {
      config: { presence: { key: self.id }, broadcast: { self: false } },
    });
    this.channel = channel;

    channel.on("presence", { event: "sync" }, () => {
      if (generation === this.generation) void this.sync(channel, generation);
    });
    channel.on("presence", { event: "join" }, ({ key }) => {
      // Tell a newcomer where we are now, not where we were when we joined.
      if (generation !== this.generation || key === self.id || !this.at) return;
      const move = this.at;
      setTimeout(() => {
        if (generation === this.generation) this.broadcast("move", { id: self.id, move });
      }, 200 + Math.random() * 600);
    });
    channel.on("broadcast", { event: "move" }, ({ payload }) => {
      if (generation !== this.generation) return;
      const id = payload?.id;
      const move = sanitizeMove(payload?.move);
      if (isPeerId(id) && id !== self.id && this.present.has(id) && move) handlers.onMove(id, move);
    });
    channel.on("broadcast", { event: "emote" }, ({ payload }) => {
      if (generation !== this.generation) return;
      const id = payload?.id;
      const emote = sanitizeEmote(payload?.emote);
      if (isPeerId(id) && id !== self.id && this.present.has(id) && emote) handlers.onEmote(id, emote);
    });

    channel.subscribe((status) => {
      if (generation !== this.generation) return;
      if (status === "SUBSCRIBED") {
        handlers.onStatus?.("online");
        void channel.track(this.presencePayload());
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        handlers.onStatus?.("offline");
      }
    });
  }

  private presencePayload() {
    return {
      appearance: this.self?.appearance,
      dooboo: this.self?.dooboo,
      pad: this.self?.pad === true,
      at: this.at,
    };
  }

  private identity(id: string): Promise<Identity | null> {
    let lookup = this.identities.get(id);
    if (!lookup) {
      lookup = Promise.resolve(
        this.client.from("profiles").select("username, display_name").eq("id", id).maybeSingle()
      ).then(
        ({ data }) => {
          if (!data) return null;
          const username = cleanUsername(data.username);
          return { name: cleanPeerName(data.display_name || username || "", "Ander"), username };
        },
        () => null
      );
      this.identities.set(id, lookup);
    }
    return lookup;
  }

  private async sync(channel: RealtimeChannel, generation: number) {
    const state = channel.presenceState() as Record<string, Array<Record<string, unknown>>>;
    const seen = new Set<string>();
    for (const [id, entries] of Object.entries(state)) {
      if (!isPeerId(id) || id === this.self?.id || entries.length === 0) continue;
      seen.add(id);
      const latest = entries[entries.length - 1];
      const identity = await this.identity(id);
      if (generation !== this.generation) return;
      const info = sanitizePeerInfo({ ...latest, name: identity?.name, username: identity?.username }, id);
      const firstSight = !this.present.has(id);
      this.present.add(id);
      this.handlers?.onPeer(info, firstSight ? sanitizeMove(latest.at) : null);
    }
    for (const id of Array.from(this.present)) {
      if (seen.has(id)) continue;
      this.present.delete(id);
      this.handlers?.onLeave(id);
    }
  }

  private broadcast(event: string, payload: Record<string, unknown>) {
    void this.channel?.send({ type: "broadcast", event, payload })?.catch(() => undefined);
  }

  setInfo(self: PeerInfo) {
    this.self = self;
    void this.channel?.track(this.presencePayload())?.catch(() => undefined);
  }

  sendMove(move: PeerMove) {
    this.at = move;
    if (this.self) this.broadcast("move", { id: this.self.id, move });
  }

  sendEmote(emote: EmoteId) {
    if (this.self) this.broadcast("emote", { id: this.self.id, emote });
  }

  leave() {
    this.generation++;
    const channel = this.channel;
    this.channel = null;
    this.handlers = null;
    this.present.clear();
    if (channel) void this.client.removeChannel(channel).catch(() => undefined);
  }
}
