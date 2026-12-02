import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeAppearance, type Appearance } from "../avatar";
import { cleanDoobooName, normalizeDoobooTraits, type Dooboo, type DoobooTraits } from "../dooboo";
import { sanitizeLayout, starterLayout, type PodLayout } from "../pod";
import { EMPTY_PROGRESS, normalizeProgress, type Progress } from "../quest";
import { StoreError, type AnderzoneSave, type AnderzoneStore, type PodState, type SavePodResult } from "./types";

type SupabaseError = { code?: string; message?: string } | null;

/** Postgres/PostgREST codes meaning anderzone.sql has not been run in this project. */
const MISSING_SCHEMA_CODES = new Set(["42P01", "42883", "PGRST202", "PGRST204", "PGRST205"]);

export function toStoreError(error: SupabaseError, action: string): StoreError {
  const code = error?.code ?? "";
  const message = error?.message ?? "";
  if (MISSING_SCHEMA_CODES.has(code)) {
    return new StoreError("ANDERZONE cloud saves are not set up for this site yet.", "unavailable");
  }
  if (code === "28000" || code === "42501" || code === "PGRST301" || /not_authenticated|JWT/i.test(message)) {
    return new StoreError("Your Board session has expired. Sign in again to keep saving.", "auth");
  }
  if (code === "23505" || /already_adopted/.test(message)) {
    return new StoreError("You have already adopted a Dooboo.", "exists");
  }
  if (code === "22023" || code === "23514" || /invalid_layout/.test(message)) {
    return new StoreError(`The server refused to ${action}: ${message.replace(/^invalid_layout:\s*/, "") || "it was not valid"}.`, "invalid");
  }
  if (!code && /fetch|network|load failed/i.test(message)) {
    return new StoreError(`Could not reach the server to ${action}. Check your connection and try again.`, "network");
  }
  return new StoreError(`Could not ${action}${message ? `: ${message}` : "."}`, code ? "unknown" : "network");
}

type DoobooRow = {
  id: string;
  name: string;
  variety: string;
  ears: string;
  pattern: string;
  bond: number;
  last_cared_at: string | null;
  adopted_at: string;
};

function doobooFromRow(row: DoobooRow): Dooboo {
  return {
    id: row.id,
    name: row.name,
    traits: normalizeDoobooTraits({ variety: row.variety, ears: row.ears, pattern: row.pattern }),
    bond: Math.max(0, Math.floor(Number(row.bond) || 0)),
    lastCaredAt: row.last_cared_at,
    adoptedAt: row.adopted_at,
  };
}

function podFromJson(raw: unknown): PodState {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    version: Number.isInteger(source.version) ? (source.version as number) : 0,
    items: sanitizeLayout(source.items),
  };
}

/** Saves to the player's Board account through Supabase, under the rules in supabase/sql/anderzone.sql. */
export class CloudStore implements AnderzoneStore {
  readonly kind = "cloud" as const;

  constructor(private readonly client: SupabaseClient, private readonly userId: string) {}

  private async attempt<T extends { error: SupabaseError }>(action: string, run: () => PromiseLike<T>): Promise<T> {
    let result: T;
    try {
      result = await run();
    } catch (error) {
      throw toStoreError({ message: error instanceof Error ? error.message : "network error" }, action);
    }
    if (result.error) throw toStoreError(result.error, action);
    return result;
  }

  async load(): Promise<AnderzoneSave> {
    const [player, pod, dooboo] = await Promise.all([
      this.attempt("load your Ander", () =>
        this.client.from("anderzone_players").select("appearance, progress").eq("user_id", this.userId).maybeSingle()
      ),
      this.attempt("load your Home Pod", () => this.client.rpc("anderzone_claim_pod")),
      this.attempt("load your Dooboo", () =>
        this.client
          .from("anderzone_dooboos")
          .select("id, name, variety, ears, pattern, bond, last_cared_at, adopted_at")
          .eq("owner_id", this.userId)
          .maybeSingle()
      ),
    ]);

    let podState = podFromJson(pod.data);
    if (podState.version === 0) {
      // A brand-new pod: furnish it with the starter set through the same validated save path.
      const seeded = await this.savePod(0, starterLayout());
      podState = seeded.pod;
    }

    const appearance = player.data?.appearance as Record<string, unknown> | undefined;
    return {
      appearance: appearance && Object.keys(appearance).length > 0 ? normalizeAppearance(appearance) : null,
      progress: player.data ? normalizeProgress(player.data.progress) : EMPTY_PROGRESS,
      pod: podState,
      dooboo: dooboo.data ? doobooFromRow(dooboo.data as DoobooRow) : null,
    };
  }

  private async savePlayer(action: string, patch: { appearance?: Appearance; progress?: Progress }) {
    await this.attempt(action, () =>
      this.client
        .from("anderzone_players")
        .upsert({ user_id: this.userId, ...patch, updated_at: new Date().toISOString() }, { onConflict: "user_id" })
    );
  }

  async saveAppearance(appearance: Appearance): Promise<void> {
    await this.savePlayer("save your Ander", { appearance: normalizeAppearance(appearance) });
  }

  async saveProgress(progress: Progress): Promise<void> {
    await this.savePlayer("save your progress", { progress: normalizeProgress(progress) });
  }

  async savePod(expectedVersion: number, items: PodLayout): Promise<SavePodResult> {
    const result = await this.attempt("save your Home Pod", () =>
      this.client.rpc("anderzone_save_pod_layout", {
        p_expected_version: expectedVersion,
        p_items: items.map((item) => ({ id: item.id, furnitureId: item.furnitureId, x: item.x, y: item.y, rot: item.rot })),
      })
    );
    const data = (result.data ?? {}) as Record<string, unknown>;
    if (data.ok === true && Number.isInteger(data.version)) {
      return { ok: true, pod: { version: data.version as number, items } };
    }
    if (data.reason === "conflict") return { ok: false, reason: "conflict", pod: podFromJson(data) };
    throw new StoreError("Could not save your Home Pod: the server sent an unexpected reply.", "unknown");
  }

  async adoptDooboo(name: string, traits: DoobooTraits): Promise<Dooboo> {
    const cleanName = cleanDoobooName(name);
    if (!cleanName) throw new StoreError("Pick a name using letters or numbers.", "invalid");
    const clean = normalizeDoobooTraits(traits);
    const result = await this.attempt("adopt your Dooboo", () =>
      this.client.rpc("anderzone_adopt_dooboo", {
        p_name: cleanName,
        p_variety: clean.variety,
        p_ears: clean.ears,
        p_pattern: clean.pattern,
      })
    );
    return doobooFromRow(result.data as DoobooRow);
  }

  async careForDooboo(): Promise<Dooboo> {
    const result = await this.attempt("look after your Dooboo", () => this.client.rpc("anderzone_care_dooboo"));
    return doobooFromRow(result.data as DoobooRow);
  }
}
