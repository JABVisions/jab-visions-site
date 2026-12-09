import { DEFAULT_APPEARANCE } from "./avatar";
import { EMOTES, isEmoteId } from "./emotes";
import { LocalTransport } from "./net/local";
import {
  cleanPeerName,
  cleanUsername,
  isPeerId,
  PEER_NAME_MAX,
  sanitizeEmote,
  sanitizeMove,
  sanitizePeerInfo,
  type PeerInfo,
  type PeerMove,
} from "./net/types";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Seen = { peers: Map<string, PeerInfo>; at: Map<string, PeerMove | null>; moves: PeerMove[]; emotes: string[]; left: string[] };

function recorder(): Seen & { handlers: Parameters<LocalTransport["join"]>[3] } {
  const seen: Seen = { peers: new Map(), at: new Map(), moves: [], emotes: [], left: [] };
  return {
    ...seen,
    handlers: {
      onPeer: (info, at) => {
        seen.peers.set(info.id, info);
        if (at || !seen.at.has(info.id)) seen.at.set(info.id, at);
      },
      onLeave: (id) => {
        seen.left.push(id);
        seen.peers.delete(id);
      },
      onMove: (_id, move) => void seen.moves.push(move),
      onEmote: (_id, emote) => void seen.emotes.push(emote),
    },
  };
}

async function main() {
  // Names: what another client claims to be called is cleaned before it is drawn.
  assert(cleanPeerName("  Nova   Star  ") === "Nova Star", "names are trimmed and inner whitespace collapsed");
  assert(cleanPeerName("<b>Nova</b>") === "bNova/b", "angle brackets are stripped from names");
  assert(cleanPeerName("a\u0000b\nc") === "ab c", "control characters are removed from names");
  assert(cleanPeerName("x".repeat(200)).length === PEER_NAME_MAX, "names are capped");
  assert(cleanPeerName("   ") === "Ander" && cleanPeerName(42) === "Ander" && cleanPeerName(null, "Guest") === "Guest", "empty or non-text names fall back");

  assert(cleanUsername("@nova_star") === "nova_star", "a leading @ is dropped from usernames");
  assert(cleanUsername("nova/../../admin") === null && cleanUsername("nova star") === null, "usernames that would change a profile link are rejected");
  assert(cleanUsername("") === null && cleanUsername(7) === null, "missing usernames are null");

  assert(isPeerId("guest-a1b2c3") && isPeerId("3f0e7a52-1c7b-4c5e-9a55-8f0f6d8a2b11"), "guest ids and user ids are valid peer ids");
  assert(!isPeerId("") && !isPeerId("a b") && !isPeerId("x".repeat(65)) && !isPeerId(12), "odd peer ids are rejected");

  // Peer info: unknown options fall back to defaults instead of reaching the renderer.
  const junk = sanitizePeerInfo({ name: "<script>", username: "../x", appearance: { skin: "lava", hair: 7 }, dooboo: { name: "!!!", traits: {} } }, "peer-1");
  assert(junk.id === "peer-1" && junk.name === "script" && junk.username === null, "peer identity is cleaned");
  assert(junk.appearance.skin === DEFAULT_APPEARANCE.skin && junk.appearance.hair === DEFAULT_APPEARANCE.hair, "unknown appearance options fall back to the default look");
  assert(junk.dooboo === null, "a Dooboo with no usable name is not shown");
  const empty = sanitizePeerInfo(null, "peer-2");
  assert(empty.name === "Ander" && empty.dooboo === null, "a peer that sends nothing still gets a safe default");
  const withPet = sanitizePeerInfo({ name: "Nova", dooboo: { name: "  Waffle  ", traits: { variety: "emberboo", ears: "nope", pattern: "spots" } } }, "peer-3");
  assert(withPet.dooboo?.name === "Waffle" && withPet.dooboo.traits.variety === "emberboo" && withPet.dooboo.traits.pattern === "spots", "a valid Dooboo is kept");
  assert(withPet.dooboo.traits.ears !== "nope", "an unknown Dooboo trait falls back");
  assert(sanitizePeerInfo({ pad: true }, "peer-4").pad === true, "an open Drop Pad is relayed");
  for (const odd of [undefined, "true", 1, {}, null]) {
    assert(sanitizePeerInfo({ pad: odd }, "peer-4").pad === false, `only a real true opens a peer's Drop Pad: ${JSON.stringify(odd)}`);
  }

  // Movement: only finite, plausible positions.
  assert(sanitizeMove({ x: 3.5, y: 4, front: false, left: true, moving: true })?.left === true, "a normal move passes");
  assert(sanitizeMove({ x: 3.5, y: 4 })?.front === true && sanitizeMove({ x: 3.5, y: 4 })?.moving === false, "missing flags get calm defaults");
  for (const bad of [null, "3,4", { x: "3", y: 4 }, { x: NaN, y: 1 }, { x: Infinity, y: 1 }, { x: 1e9, y: 1 }, { y: 2 }]) {
    assert(sanitizeMove(bad) === null, `a bad move is dropped: ${JSON.stringify(bad)}`);
  }

  assert(EMOTES.every((emote) => isEmoteId(emote.id) && sanitizeEmote(emote.id) === emote.id), "every listed emote is accepted");
  assert(sanitizeEmote("<img>") === null && sanitizeEmote(3) === null && sanitizeEmote("toString") === null, "anything else is not an emote");

  // LocalTransport: two tabs in one room see each other; a third in another room does not.
  if (typeof BroadcastChannel !== "undefined") {
    const info = (id: string, name: string): PeerInfo => ({ id, name, username: null, appearance: DEFAULT_APPEARANCE, dooboo: null, pad: false });
    const spot = (x: number, y: number): PeerMove => ({ x, y, front: true, left: false, moving: false });
    const a = new LocalTransport();
    const b = new LocalTransport();
    const c = new LocalTransport();
    const seenA = recorder();
    const seenB = recorder();
    const seenC = recorder();
    try {
      a.join("check-room", info("tab-a", "Ada"), spot(1, 1), seenA.handlers);
      await wait(30);
      b.join("check-room", info("tab-b", "Bo"), spot(5, 6), seenB.handlers);
      c.join("check-other-room", info("tab-c", "Cy"), spot(2, 2), seenC.handlers);
      await wait(80);
      assert(seenA.peers.get("tab-b")?.name === "Bo", "the first tab sees the newcomer");
      assert(seenB.peers.get("tab-a")?.name === "Ada", "the newcomer is answered without waiting for a heartbeat");
      assert(seenA.at.get("tab-b")?.x === 5 && seenB.at.get("tab-a")?.x === 1, "both learn where the other is standing");
      assert(seenC.peers.size === 0 && !seenA.peers.has("tab-c"), "tabs in different rooms do not see each other");

      b.sendMove({ x: 7, y: 6, front: false, left: true, moving: true });
      b.sendEmote("wave");
      b.setInfo({ ...info("tab-b", "Bo"), dooboo: { name: "Waffle", traits: { variety: "emberboo", ears: "bat", pattern: "belly" } } });
      await wait(60);
      assert(seenA.moves.length === 1 && seenA.moves[0].x === 7 && seenA.moves[0].moving, "moves arrive");
      assert(seenA.emotes.join() === "wave", "emotes arrive");
      assert(seenA.peers.get("tab-b")?.dooboo?.name === "Waffle", "a look change reaches peers");
      assert(seenA.peers.get("tab-b")?.pad === false, "a peer's Drop Pad starts closed");
      b.setInfo({ ...info("tab-b", "Bo"), pad: true });
      await wait(60);
      assert(seenA.peers.get("tab-b")?.pad === true, "opening a Drop Pad reaches peers");
      assert(seenA.moves.length === 1, "opening a Drop Pad does not move anyone");
      assert(seenB.moves.length === 0 && seenB.emotes.length === 0, "a tab does not hear its own messages");

      // A stranger who never said hello cannot move or emote for anyone.
      const rogue = new BroadcastChannel("anderzone:check-room");
      rogue.postMessage({ t: "move", id: "ghost", move: { x: 1, y: 1 } });
      rogue.postMessage({ t: "emote", id: "ghost", emote: "wave" });
      rogue.postMessage({ t: "hello", id: "bad id!", info: {}, at: null });
      rogue.postMessage({ t: "move", id: "tab-b", move: { x: "far", y: 1 } });
      rogue.postMessage(null);
      await wait(60);
      rogue.close();
      assert(seenA.moves.length === 1 && seenA.emotes.length === 1, "messages from unknown senders and malformed moves are ignored");
      assert(!seenA.peers.has("bad id!"), "a peer with an invalid id is not added");

      b.leave();
      await wait(60);
      assert(seenA.left.join() === "tab-b" && !seenA.peers.has("tab-b"), "leaving is announced");
    } finally {
      a.leave();
      b.leave();
      c.leave();
    }
  }

  console.log("anderzone net checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
