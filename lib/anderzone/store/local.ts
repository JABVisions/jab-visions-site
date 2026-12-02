import { normalizeAppearance, type Appearance } from "../avatar";
import { applyCare, cleanDoobooName, normalizeDoobooTraits, type Dooboo, type DoobooTraits } from "../dooboo";
import { sanitizeLayout, starterLayout, type PodLayout } from "../pod";
import { EMPTY_PROGRESS, normalizeProgress, type Progress } from "../quest";
import { StoreError, type AnderzoneSave, type AnderzoneStore, type SavePodResult } from "./types";

export type KeyValue = Pick<Storage, "getItem" | "setItem">;

export const LOCAL_SAVE_PREFIX = "anderzone.save.v1:";

function parseDooboo(raw: unknown): Dooboo | null {
  if (!raw || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;
  const name = typeof source.name === "string" ? cleanDoobooName(source.name) : null;
  if (!name || typeof source.id !== "string") return null;
  return {
    id: source.id,
    name,
    traits: normalizeDoobooTraits(source.traits),
    bond: Number.isFinite(source.bond) ? Math.max(0, Math.floor(source.bond as number)) : 0,
    lastCaredAt: typeof source.lastCaredAt === "string" ? source.lastCaredAt : null,
    adoptedAt: typeof source.adoptedAt === "string" ? source.adoptedAt : new Date(0).toISOString(),
  };
}

/** Rebuild a save from stored JSON. Anything unreadable falls back to a fresh save. */
export function parseSave(text: string | null): AnderzoneSave {
  let raw: Record<string, unknown> = {};
  try {
    const parsed: unknown = text ? JSON.parse(text) : null;
    if (parsed && typeof parsed === "object") raw = parsed as Record<string, unknown>;
  } catch {
    raw = {};
  }
  const pod = raw.pod && typeof raw.pod === "object" ? (raw.pod as Record<string, unknown>) : null;
  const version = pod && Number.isInteger(pod.version) && (pod.version as number) > 0 ? (pod.version as number) : 0;
  return {
    appearance: raw.appearance && typeof raw.appearance === "object" ? normalizeAppearance(raw.appearance) : null,
    progress: raw.progress ? normalizeProgress(raw.progress) : EMPTY_PROGRESS,
    pod: version > 0 ? { version, items: sanitizeLayout(pod?.items) } : { version: 1, items: starterLayout() },
    dooboo: parseDooboo(raw.dooboo),
  };
}

/**
 * Saves to this device only. Used for guests, and for signed-in players when
 * the Supabase project does not have ANDERZONE's tables yet.
 */
export class LocalStore implements AnderzoneStore {
  readonly kind = "local" as const;
  private readonly key: string;

  constructor(private readonly storage: KeyValue, owner: string, private readonly now: () => number = Date.now) {
    this.key = `${LOCAL_SAVE_PREFIX}${owner}`;
  }

  private read(): AnderzoneSave {
    try {
      return parseSave(this.storage.getItem(this.key));
    } catch {
      return parseSave(null);
    }
  }

  private write(save: AnderzoneSave) {
    try {
      this.storage.setItem(this.key, JSON.stringify(save));
    } catch {
      throw new StoreError("This device would not store your save (storage is full or blocked).", "unknown");
    }
  }

  async load(): Promise<AnderzoneSave> {
    return this.read();
  }

  async saveAppearance(appearance: Appearance): Promise<void> {
    this.write({ ...this.read(), appearance: normalizeAppearance(appearance) });
  }

  async saveProgress(progress: Progress): Promise<void> {
    this.write({ ...this.read(), progress: normalizeProgress(progress) });
  }

  async savePod(expectedVersion: number, items: PodLayout): Promise<SavePodResult> {
    const save = this.read();
    if (save.pod.version !== expectedVersion) return { ok: false, reason: "conflict", pod: save.pod };
    const clean = sanitizeLayout(items);
    if (clean.length !== items.length) {
      throw new StoreError("That layout has pieces that do not fit. Nothing was saved.", "invalid");
    }
    const pod = { version: expectedVersion + 1, items: clean };
    this.write({ ...save, pod });
    return { ok: true, pod };
  }

  async adoptDooboo(name: string, traits: DoobooTraits): Promise<Dooboo> {
    const save = this.read();
    if (save.dooboo) throw new StoreError("You have already adopted a Dooboo.", "exists");
    const cleanName = cleanDoobooName(name);
    if (!cleanName) throw new StoreError("Pick a name using letters or numbers.", "invalid");
    const now = this.now();
    const dooboo: Dooboo = {
      id: `local-${now.toString(36)}`,
      name: cleanName,
      traits: normalizeDoobooTraits(traits),
      bond: 0,
      lastCaredAt: null,
      adoptedAt: new Date(now).toISOString(),
    };
    this.write({ ...save, dooboo });
    return dooboo;
  }

  async careForDooboo(): Promise<Dooboo> {
    const save = this.read();
    if (!save.dooboo) throw new StoreError("You have not adopted a Dooboo yet.", "invalid");
    const dooboo = applyCare(save.dooboo, this.now());
    this.write({ ...save, dooboo });
    return dooboo;
  }
}
