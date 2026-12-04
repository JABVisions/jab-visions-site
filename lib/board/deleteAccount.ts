import type { SupabaseClient } from "@supabase/supabase-js";

// Deletes a member's Board account and their data (Apple App Store guideline 5.1.1(v)).
// - Their profile, drops, comments, messages, room posts, uploads, Pay Drops and banking link are removed.
// - Rooms and forums they created stay for their members (only the member's own content inside goes).
// - Pay Drops sales/payout records stay for taxes and refunds, unlinked from the member.

const OWNED_ROWS: Array<[table: string, column: string]> = [
  ["board_activity", "user_id"],
  ["board_drop_comments", "user_id"],
  ["board_drop_drafts", "user_id"],
  ["board_drops", "user_id"],
  ["board_feed", "user_id"],
  ["board_feed_posts", "user_id"],
  ["board_posts", "user_id"],
  ["board_portfolio_items", "user_id"],
  ["board_work_posts", "user_id"],
  ["board_work_messages", "user_id"],
  ["board_assets", "user_id"],
  ["drops", "user_id"],
  ["posts", "user_id"],
  ["forums", "author_id"],
  ["forum_threads", "author_id"],
  ["board_direct_messages", "sender_id"],
  ["board_direct_messages", "recipient_id"],
  ["board_notifications", "recipient_id"],
  ["board_notifications", "actor_id"],
  ["room_posts", "author_id"],
  ["room_drop_shares", "shared_by"],
  ["room_notifications", "actor_id"],
  ["room_members", "user_id"],
  ["room_presence", "user_id"],
  ["room_session_participants", "user_id"],
  ["board_presence", "user_id"],
  ["board_orbit", "user_id"],
  ["ryderz_raid_leaderboard", "user_id"],
  ["board_pay_drops", "owner_id"],
  ["board_banking_profiles", "user_id"],
];

// Kept for taxes and refunds, with the member's id removed.
const UNLINK_ROWS: Array<[table: string, column: string]> = [
  ["pay_drop_transactions", "recipient_id"],
  ["pay_drop_transactions", "payer_id"],
];

const STORAGE_BUCKETS = ["board-media", "board-docs", "board-avatars"];
const MAX_FILES = 5000;

// Tables or columns that don't exist in this project are skipped, not treated as failures.
function isMissing(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return ["42P01", "42703", "PGRST204", "PGRST205"].includes(String(error.code || "")) ||
    /does not exist|could not find/i.test(String(error.message || ""));
}

async function listFiles(admin: SupabaseClient, bucket: string, prefix: string, out: string[]) {
  for (let offset = 0; out.length < MAX_FILES; offset += 1000) {
    const { data, error } = await admin.storage.from(bucket).list(prefix, { limit: 1000, offset });
    if (error || !data?.length) return;
    for (const item of data) {
      const path = `${prefix}/${item.name}`;
      // Folders have no id; walk into them.
      if (item.id) out.push(path);
      else await listFiles(admin, bucket, path, out);
      if (out.length >= MAX_FILES) return;
    }
    if (data.length < 1000) return;
  }
}

async function removeUploads(admin: SupabaseClient, userId: string, problems: string[]) {
  for (const bucket of STORAGE_BUCKETS) {
    const files: string[] = [];
    // Uploads live under "<userId>/..." or "uploads/<userId>/...".
    await listFiles(admin, bucket, userId, files);
    await listFiles(admin, bucket, `uploads/${userId}`, files);
    for (let i = 0; i < files.length; i += 100) {
      const { error } = await admin.storage.from(bucket).remove(files.slice(i, i + 100));
      if (error && !/not found/i.test(error.message)) problems.push(`${bucket}: ${error.message}`);
    }
  }
}

export async function deleteBoardAccount(admin: SupabaseClient, userId: string) {
  const problems: string[] = [];

  await removeUploads(admin, userId, problems);

  for (const [table, column] of UNLINK_ROWS) {
    const { error } = await admin.from(table).update({ [column]: null }).eq(column, userId);
    if (error && !isMissing(error)) problems.push(`${table}.${column}: ${error.message}`);
  }

  for (const [table, column] of OWNED_ROWS) {
    const { error } = await admin.from(table).delete().eq(column, userId);
    if (error && !isMissing(error)) problems.push(`${table}.${column}: ${error.message}`);
  }

  // Removes the login itself; the profile and anything still linked to it cascade.
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (problems.length) console.error("[board] account deletion cleanup issues", userId, problems);
  if (error && !/not found/i.test(error.message)) {
    console.error("[board] account deletion failed", userId, error.message);
    return { ok: false as const, problems };
  }
  return { ok: true as const, problems };
}
