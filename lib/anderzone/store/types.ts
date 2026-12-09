import type { Appearance } from "../avatar";
import type { Dooboo, DoobooTraits } from "../dooboo";
import type { PodLayout } from "../pod";
import type { Progress } from "../quest";

export type PodState = {
  /** Version the layout was last saved as. A save must quote it back. */
  version: number;
  items: PodLayout;
};

export type AnderzoneSave = {
  /** null until the player has made their Ander. */
  appearance: Appearance | null;
  progress: Progress;
  pod: PodState;
  dooboo: Dooboo | null;
};

/**
 * A pod save either lands, or reports that the pod changed somewhere else
 * since it was loaded. On a conflict nothing is written and the caller gets
 * the newer pod so the player can choose what to keep.
 */
export type SavePodResult = { ok: true; pod: PodState } | { ok: false; reason: "conflict"; pod: PodState };

export type StoreErrorCode =
  /** ANDERZONE's tables are not installed in this Supabase project. */
  | "unavailable"
  | "network"
  | "auth"
  | "invalid"
  | "exists"
  | "unknown";

export class StoreError extends Error {
  constructor(message: string, readonly code: StoreErrorCode) {
    super(message);
    this.name = "StoreError";
  }
}

/** Where a player's ANDERZONE data lives. Every method rejects with a StoreError on failure. */
export interface AnderzoneStore {
  readonly kind: "cloud" | "local";
  load(): Promise<AnderzoneSave>;
  saveAppearance(appearance: Appearance): Promise<void>;
  saveProgress(progress: Progress): Promise<void>;
  savePod(expectedVersion: number, items: PodLayout): Promise<SavePodResult>;
  adoptDooboo(name: string, traits: DoobooTraits): Promise<Dooboo>;
  /** Record a pet, play or treat. Returns the Dooboo as the store now has it. */
  careForDooboo(): Promise<Dooboo>;
}
