"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BOARD_OPTIONS_STORAGE_KEY } from "@/lib/board/optionsSettings";
import { BOARD_PROFILE_STORAGE_KEY } from "@/lib/board/profileStorage";
import { supabaseBrowser } from "@/lib/supabase/browser";

function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

/** Options > Account: lets a member permanently delete their Board account. */
export default function DeleteAccountCard({ night }: { night: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const ready = typed.trim() === "DELETE" && !busy;

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy]);

  function close() {
    if (busy) return;
    setOpen(false);
    setTyped("");
    setError("");
  }

  async function confirmDelete() {
    if (!ready) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/board/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "DELETE" }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.message || "We couldn't delete your account. Please try again.");
      }
      try {
        await supabaseBrowser().auth.signOut({ scope: "local" });
      } catch {
        // The server already cleared the session.
      }
      try {
        window.localStorage.removeItem(BOARD_PROFILE_STORAGE_KEY);
        window.localStorage.removeItem(BOARD_OPTIONS_STORAGE_KEY);
      } catch {
        // Storage can be unavailable in private modes.
      }
      router.replace("/board/login?deleted=1");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "We couldn't delete your account. Please try again.");
      setBusy(false);
    }
  }

  const muted = night ? "text-white/60" : "text-black/60";

  return (
    <div
      className={cx(
        "rounded-2xl border p-5",
        night ? "border-red-300/35 bg-red-950/25" : "border-red-500/25 bg-red-50/70"
      )}
    >
      <div className={cx("text-sm font-semibold", night ? "text-red-100" : "text-red-800")}>Delete account</div>
      <div className={cx("mt-1 text-xs", muted)}>
        Permanently delete your Board account and everything you&apos;ve shared. This can&apos;t be undone.
      </div>
      <button
        type="button"
        data-testid="delete-account-open"
        onClick={() => setOpen(true)}
        className={cx(
          "mt-4 rounded-2xl border px-4 py-2 text-sm font-semibold",
          night
            ? "border-red-300/45 bg-red-500/20 text-red-50 hover:bg-red-500/30"
            : "border-red-600/30 bg-red-600 text-white hover:bg-red-700"
        )}
      >
        Delete my account
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 p-4 sm:items-center"
          onClick={close}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-title"
            data-testid="delete-account-dialog"
            onClick={(e) => e.stopPropagation()}
            className={cx(
              "w-full max-w-md rounded-2xl border p-5 shadow-2xl",
              night ? "border-white/15 bg-[#2b2c2d] text-white/85" : "border-black/10 bg-white text-black/80"
            )}
          >
            <h2 id="delete-account-title" className="text-lg font-semibold">
              Delete your Board account?
            </h2>
            <ul className={cx("mt-3 list-disc space-y-1 pl-5 text-sm", muted)}>
              <li>Your profile, drops, comments, messages, room posts and uploads are permanently deleted.</li>
              <li>Your Pay Drops and banking connection are removed. Your Stripe account itself stays with Stripe.</li>
              <li>Rooms you created stay for their members.</li>
              <li>Payment records are kept for taxes and refunds, without your name.</li>
            </ul>

            <label className="mt-4 block text-sm font-medium" htmlFor="delete-account-confirm">
              Type DELETE to confirm
            </label>
            <input
              id="delete-account-confirm"
              ref={inputRef}
              data-testid="delete-account-input"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void confirmDelete();
              }}
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              disabled={busy}
              className={cx(
                "mt-2 w-full rounded-xl border px-3 py-2 text-base outline-none",
                night ? "border-white/20 bg-black/30 text-white" : "border-black/15 bg-white text-black"
              )}
            />

            {error ? (
              <div className="mt-3 rounded-xl border border-red-500/30 bg-red-950/40 p-3 text-sm text-red-100" role="alert">
                {error}
              </div>
            ) : null}

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={close}
                disabled={busy}
                className={cx(
                  "rounded-2xl border px-4 py-2 text-sm",
                  night ? "border-white/15 bg-white/6 text-white/80" : "border-black/10 bg-white text-black/70"
                )}
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="delete-account-confirm"
                onClick={() => void confirmDelete()}
                disabled={!ready}
                className={cx(
                  "rounded-2xl px-4 py-2 text-sm font-semibold text-white",
                  ready ? "bg-red-600 hover:bg-red-700" : "cursor-not-allowed bg-red-600/40"
                )}
              >
                {busy ? "Deleting…" : "Delete my account"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
