import { DEFAULT_APPEARANCE, normalizeAppearance, randomAppearance } from "./avatar";
import { applyCare, bondTitle, CARE_COOLDOWN_MS, cleanDoobooName, doobooMood, normalizeDoobooTraits } from "./dooboo";
import { starterLayout } from "./pod";
import { completeStep, currentStep, EMPTY_PROGRESS, normalizeProgress, QUEST_STEPS, questComplete } from "./quest";
import { LocalStore, openStore, StoreError } from "./store";
import { LOCAL_SAVE_PREFIX, parseSave } from "./store/local";
import { toStoreError } from "./store/cloud";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

class MemoryStorage {
  readonly map = new Map<string, string>();
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
}

async function rejects(run: () => Promise<unknown>, code: string, message: string) {
  try {
    await run();
  } catch (error) {
    assert(error instanceof StoreError && error.code === code, `${message} (got ${String(error)})`);
    return;
  }
  throw new Error(`${message} (did not reject)`);
}

async function main() {
  // Avatar data.
  assert(normalizeAppearance(null).hair === DEFAULT_APPEARANCE.hair, "missing appearance falls back to the default");
  assert(normalizeAppearance({ hair: "<script>", skin: 7 }).hair === DEFAULT_APPEARANCE.hair, "unknown options are replaced");
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 50; i++) {
    const look = randomAppearance(random);
    assert(JSON.stringify(normalizeAppearance(look)) === JSON.stringify(look), "random appearances only use valid options");
  }

  // Dooboo rules.
  assert(cleanDoobooName("  Sir   Fluff  ") === "Sir Fluff", "names are trimmed and single-spaced");
  assert(cleanDoobooName("<b>Zap</b>!!") === "bZapb", "markup and punctuation are stripped from names");
  assert(cleanDoobooName("!!!") === null && cleanDoobooName("   ") === null, "a name with nothing usable is refused");
  assert((cleanDoobooName("A".repeat(40)) ?? "").length === 14, "names are capped at 14 characters");
  assert(normalizeDoobooTraits({ variety: "dragon" }).variety === "bubbleboo", "unknown varieties fall back");
  const now = Date.parse("2026-01-10T12:00:00Z");
  assert(doobooMood(null, now) === "content", "a never-petted Dooboo is content, not sad");
  assert(doobooMood(new Date(now - 60_000).toISOString(), now) === "happy", "a recently petted Dooboo is happy");
  assert(doobooMood(new Date(now - 90 * 86_400_000).toISOString(), now) === "sleepy", "a long-unvisited Dooboo is only sleepy");
  const pet = { id: "d", name: "Zap", traits: normalizeDoobooTraits({}), bond: 3, lastCaredAt: null, adoptedAt: new Date(now).toISOString() };
  const cared = applyCare(pet, now);
  assert(cared.bond === 4 && cared.lastCaredAt !== null, "caring raises bond");
  assert(applyCare(cared, now + 1000).bond === 4, "caring again inside the cooldown does not farm bond");
  assert(applyCare(cared, now + CARE_COOLDOWN_MS).bond === 5, "caring after the cooldown raises bond again");
  assert(bondTitle(0) === "New friend" && bondTitle(10_000) === "Inseparable", "bond titles clamp at both ends");

  // Quest.
  assert(currentStep(EMPTY_PROGRESS)?.id === QUEST_STEPS[0].id, "the quest starts at its first step");
  const stepped = completeStep(EMPTY_PROGRESS, "meet_guide");
  assert(completeStep(stepped, "meet_guide") === stepped, "completing a step twice changes nothing");
  assert(completeStep(stepped, "win_the_game") === stepped, "unknown steps are ignored");
  assert(normalizeProgress({ done: ["meet_guide", "meet_guide", "cheat", 4] }).done.length === 1, "saved progress keeps only real steps");
  assert(questComplete(QUEST_STEPS.reduce((progress, step) => completeStep(progress, step.id), EMPTY_PROGRESS)), "all steps done completes the quest");

  // Local store: the first-playable loop, then a "return later".
  const storage = new MemoryStorage();
  let clock = now;
  const store = new LocalStore(storage, "guest", () => clock);
  const fresh = await store.load();
  assert(fresh.appearance === null && fresh.dooboo === null, "a new save has no Ander or Dooboo yet");
  assert(fresh.pod.version === 1 && fresh.pod.items.length === starterLayout().length, "a new pod comes with starter furniture");

  await store.saveAppearance({ ...DEFAULT_APPEARANCE, hair: "mohawk" });
  await store.saveProgress(stepped);
  const layout = [...fresh.pod.items, { id: "sofa", furnitureId: "couch", x: 3, y: 5, rot: 0 as const }];
  const saved = await store.savePod(fresh.pod.version, layout);
  assert(saved.ok && saved.pod.version === 2, "saving a pod bumps its version");
  const dooboo = await store.adoptDooboo("  Biscuit ", { variety: "emberboo", ears: "tuft", pattern: "socks" });
  assert(dooboo.name === "Biscuit" && dooboo.traits.variety === "emberboo" && dooboo.bond === 0, "adoption stores a cleaned name and traits");

  const later = await new LocalStore(storage, "guest").load();
  assert(later.appearance?.hair === "mohawk", "the Ander is still there on return");
  assert(later.progress.done.includes("meet_guide"), "quest progress is still there on return");
  assert(later.pod.version === 2 && later.pod.items.some((item) => item.id === "sofa"), "placed furniture is still there on return");
  assert(later.dooboo?.name === "Biscuit", "the Dooboo is still there on return");

  // Stale saves are refused, not merged or silently dropped.
  const stale = await store.savePod(1, starterLayout());
  assert(!stale.ok && stale.reason === "conflict" && stale.pod.version === 2, "saving from an old version reports a conflict");
  assert((await store.load()).pod.items.some((item) => item.id === "sofa"), "a conflicting save leaves the stored pod untouched");
  await rejects(
    () => store.savePod(2, [...layout, { id: "clash", furnitureId: "plant", x: 3, y: 5, rot: 0 }]),
    "invalid",
    "an overlapping layout is rejected"
  );
  assert((await store.load()).pod.version === 2, "a rejected save does not bump the version");

  await rejects(() => store.adoptDooboo("Second", { variety: "mossboo", ears: "bat", pattern: "plain" }), "exists", "only one Dooboo per player");
  await rejects(() => new LocalStore(new MemoryStorage(), "x").adoptDooboo("!!!", normalizeDoobooTraits({})), "invalid", "a Dooboo needs a usable name");
  await rejects(() => new LocalStore(new MemoryStorage(), "x").careForDooboo(), "invalid", "caring needs a Dooboo");
  const caredFor = await store.careForDooboo();
  assert(caredFor.bond === 1, "caring through the store raises bond");
  clock += 1000;
  assert((await store.careForDooboo()).bond === 1, "the store applies the care cooldown");

  // Saves are per player on a shared device.
  assert((await new LocalStore(storage, "someone-else").load()).dooboo === null, "another player on this device has their own save");
  assert(storage.map.has(`${LOCAL_SAVE_PREFIX}guest`), "guest saves use the guest key");

  // Corrupt saves load as a fresh, valid save rather than crashing.
  assert(parseSave("{not json").pod.items.length === starterLayout().length, "corrupt JSON loads as a fresh save");
  const mangled = parseSave(JSON.stringify({ appearance: { hair: 9 }, pod: { version: 3, items: [{ id: "a", furnitureId: "ghost", x: 0, y: 0, rot: 0 }] }, dooboo: { id: "x", name: "<>" } }));
  assert(mangled.pod.version === 3 && mangled.pod.items.length === 0 && mangled.dooboo === null, "invalid parts of a save are dropped");

  const failing = { getItem: () => null, setItem: () => { throw new Error("QuotaExceededError"); } };
  await rejects(() => new LocalStore(failing, "x").saveAppearance(DEFAULT_APPEARANCE), "unknown", "a storage failure surfaces as an error");

  // Store selection.
  const guest = await openStore({ userId: null, client: null, storage });
  assert(guest.store.kind === "local" && guest.save.dooboo?.name === "Biscuit" && !guest.cloudUnavailable, "guests use the device save");
  const offlineUser = await openStore({ userId: "user-1", client: null, storage });
  assert(offlineUser.store.kind === "local" && offlineUser.save.dooboo === null, "a signed-in player without Supabase gets their own device save");

  // Cloud error mapping.
  assert(toStoreError({ code: "PGRST205", message: "Could not find the table" }, "load").code === "unavailable", "a missing table means cloud saves are not installed");
  assert(toStoreError({ code: "PGRST202", message: "Could not find the function" }, "load").code === "unavailable", "a missing function means cloud saves are not installed");
  assert(toStoreError({ code: "22023", message: "invalid_layout: items overlap" }, "save your Home Pod").code === "invalid", "server validation failures are reported as invalid");
  assert(toStoreError({ code: "22023", message: "invalid_layout: items overlap" }, "save your Home Pod").message.includes("items overlap"), "the server's reason is shown to the player");
  assert(toStoreError({ code: "23505", message: "already_adopted" }, "adopt").code === "exists", "a second adoption is reported as already adopted");
  assert(toStoreError({ message: "TypeError: Failed to fetch" }, "save").code === "network", "fetch failures are reported as network errors");
  assert(toStoreError({ code: "28000", message: "not_authenticated" }, "save").code === "auth", "an expired session is reported as auth");

  console.log("anderzone store + data checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
