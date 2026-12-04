import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { deleteBoardAccount } from "@/lib/board/deleteAccount";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { createSupabaseRouteClient } from "@/lib/supabase/routeClient";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function jsonError(status: number, message: string) {
  return NextResponse.json({ ok: false, message }, { status });
}

// Permanently deletes the signed-in member's Board account and data.
export async function POST(request: NextRequest) {
  const { supabase, applyCookies } = createSupabaseRouteClient(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return applyCookies(jsonError(401, "Sign in to delete your account."));
  }

  const body = await request.json().catch(() => null);
  if (body?.confirm !== "DELETE") {
    return applyCookies(jsonError(400, "Type DELETE to confirm."));
  }

  const { url } = getSupabasePublicConfig();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRoleKey) {
    return applyCookies(
      jsonError(503, "Account deletion isn't available right now. Email support@jabvisions.com and we'll delete it for you.")
    );
  }

  const admin = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const result = await deleteBoardAccount(admin, user.id);
  if (!result.ok) {
    return applyCookies(
      jsonError(500, "We couldn't finish deleting your account. Please try again, or email support@jabvisions.com.")
    );
  }

  // Clears the Board session cookies on this device.
  await supabase.auth.signOut().catch(() => undefined);
  return applyCookies(NextResponse.json({ ok: true }));
}
