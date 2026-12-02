const AUTH_ROUTE_PREFIXES = [
  "/board/login",
  "/board/signup",
  "/board/forgot-password",
  "/board/reset-password",
];

const ANDERZONE_PATH = "/anderzone";

export function isBoardAuthRoute(pathname: string) {
  return AUTH_ROUTE_PREFIXES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`)
  );
}

/** Hallway + Room interiors stay readable without a session or cached store. */
export function isPublicForumsRoute(pathname: string) {
  return pathname === "/board/forums" || pathname.startsWith("/board/forums/");
}

export function isPublicBoardRoute(pathname: string) {
  if (
    pathname === "/board" ||
    isBoardAuthRoute(pathname) ||
    isPublicForumsRoute(pathname) ||
    pathname === "/board/onboarding" ||
    pathname === "/board/preview"
  ) {
    return true;
  }

  return /^\/board\/profile\/[^/]+$/.test(pathname);
}

export function safeBoardNext(
  raw: string | null | undefined,
  fallback = "/board/feed"
) {
  if (!raw) return fallback;

  let value = raw.trim();
  try {
    if (value.includes("%")) value = decodeURIComponent(value);
  } catch {
    return fallback;
  }

  // ANDERZONE lives outside /board but signs players in through Board.
  if (value === ANDERZONE_PATH) return value;
  if (!value.startsWith("/board")) return fallback;
  if (value.startsWith("//") || value.includes("://")) return fallback;
  if (value.includes("\\")) return fallback;

  const pathOnly = value.split("?")[0] || "";
  if (pathOnly === "/board" || isBoardAuthRoute(pathOnly)) return fallback;

  return value;
}
