import type { SupabaseClient } from "@supabase/supabase-js";
import { CloudStore } from "./cloud";
import { LocalStore, type KeyValue } from "./local";
import { StoreError, type AnderzoneSave, type AnderzoneStore } from "./types";

export type OpenedStore = {
  store: AnderzoneStore;
  save: AnderzoneSave;
  /** True when a signed-in player is on device saves because the cloud tables are missing. */
  cloudUnavailable: boolean;
};

export type OpenStoreOptions = {
  /** Board user id, or null for a guest. */
  userId: string | null;
  /** Supabase client, or null when Supabase is not configured. */
  client: SupabaseClient | null;
  storage: KeyValue;
};

/**
 * Pick where this player's save lives and load it. Signed-in players use the
 * cloud; guests use the device. If the project has not installed ANDERZONE's
 * tables, a signed-in player quietly falls back to a device save keyed by
 * their account, so the world is still playable.
 */
export async function openStore({ userId, client, storage }: OpenStoreOptions): Promise<OpenedStore> {
  if (userId && client) {
    const cloud = new CloudStore(client, userId);
    try {
      return { store: cloud, save: await cloud.load(), cloudUnavailable: false };
    } catch (error) {
      if (!(error instanceof StoreError) || error.code !== "unavailable") throw error;
      const local = new LocalStore(storage, userId);
      return { store: local, save: await local.load(), cloudUnavailable: true };
    }
  }
  const local = new LocalStore(storage, userId ?? "guest");
  return { store: local, save: await local.load(), cloudUnavailable: false };
}

export { CloudStore } from "./cloud";
export { LocalStore } from "./local";
export { StoreError } from "./types";
export type { AnderzoneSave, AnderzoneStore, PodState, SavePodResult } from "./types";
