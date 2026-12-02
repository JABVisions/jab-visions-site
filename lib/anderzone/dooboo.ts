/**
 * Dooboos: the small furry companions native to ANDERZONE. A Dooboo is a
 * variety (which fixes its colour and temperament) plus a few individual
 * traits, so two pets of the same variety still look different.
 */

export type DoobooVariety = {
  id: string;
  name: string;
  personality: string;
  blurb: string;
  color: number;
  accent: number;
};

export const DOOBOO_VARIETIES: DoobooVariety[] = [
  {
    id: "bubbleboo",
    name: "Bubbleboo",
    personality: "Affectionate and playful",
    blurb: "Follows close and bounces when you stop to say hello.",
    color: 0xff8fd0,
    accent: 0xffd9f0,
  },
  {
    id: "zappaboo",
    name: "Zappaboo",
    personality: "Hyperactive and curious",
    blurb: "Never sits still for long. Investigates everything that glows.",
    color: 0xffd83a,
    accent: 0xd4ff3a,
  },
  {
    id: "mossboo",
    name: "Mossboo",
    personality: "Sleepy and gentle",
    blurb: "Happiest curled up somewhere soft. Naps at every opportunity.",
    color: 0x5fd08a,
    accent: 0xc8f5a0,
  },
  {
    id: "frostboo",
    name: "Frostboo",
    personality: "Shy and observant",
    blurb: "Hangs back and watches first, then warms up for good.",
    color: 0x9fdcff,
    accent: 0xf0fbff,
  },
  {
    id: "nibbaboo",
    name: "Nibbaboo",
    personality: "Cheeky and mischievous",
    blurb: "Will absolutely nibble your shoelaces. Means well.",
    color: 0x9a6cff,
    accent: 0xff9ae0,
  },
  {
    id: "emberboo",
    name: "Emberboo",
    personality: "Brave and adventurous",
    blurb: "First through every portal and proud of it.",
    color: 0xff7a3a,
    accent: 0xffd83a,
  },
];

export const DOOBOO_EARS = [
  { id: "bat", label: "Bat" },
  { id: "floppy", label: "Floppy" },
  { id: "round", label: "Round" },
  { id: "tuft", label: "Tufted" },
] as const;

export const DOOBOO_PATTERNS = [
  { id: "plain", label: "Plain" },
  { id: "belly", label: "Soft belly" },
  { id: "spots", label: "Spots" },
  { id: "stripes", label: "Stripes" },
  { id: "mask", label: "Mask" },
  { id: "socks", label: "Socks" },
] as const;

export type DoobooTraits = {
  variety: string;
  ears: string;
  pattern: string;
};

export type Dooboo = {
  id: string;
  name: string;
  traits: DoobooTraits;
  /** Grows by one each time the owner cares for the Dooboo. Never goes down. */
  bond: number;
  /** ISO time of the last pet, play or treat; null if never cared for. */
  lastCaredAt: string | null;
  adoptedAt: string;
};

export const DEFAULT_DOOBOO_TRAITS: DoobooTraits = { variety: "bubbleboo", ears: "bat", pattern: "belly" };

export function normalizeDoobooTraits(raw: unknown): DoobooTraits {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const variety = DOOBOO_VARIETIES.some((v) => v.id === source.variety) ? String(source.variety) : DEFAULT_DOOBOO_TRAITS.variety;
  const ears = DOOBOO_EARS.some((e) => e.id === source.ears) ? String(source.ears) : DEFAULT_DOOBOO_TRAITS.ears;
  const pattern = DOOBOO_PATTERNS.some((p) => p.id === source.pattern) ? String(source.pattern) : DEFAULT_DOOBOO_TRAITS.pattern;
  return { variety, ears, pattern };
}

export function doobooTraitsKey(traits: DoobooTraits): string {
  return `${traits.variety}|${traits.ears}|${traits.pattern}`;
}

export function varietyOf(traits: DoobooTraits): DoobooVariety {
  return DOOBOO_VARIETIES.find((v) => v.id === traits.variety) ?? DOOBOO_VARIETIES[0];
}

export const DOOBOO_NAME_MAX = 14;

/**
 * Dooboo names are shown to other players, so they are limited to plain
 * letters, digits, spaces, hyphens and apostrophes. Returns the cleaned name,
 * or null when nothing usable is left.
 */
export function cleanDoobooName(raw: string): string | null {
  const cleaned = raw
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N} '\-]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, DOOBOO_NAME_MAX)
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

export type DoobooMood = "happy" | "content" | "sleepy";

const HOUR = 60 * 60 * 1000;

/**
 * Mood only ever reflects how recently the Dooboo was cared for. There is no
 * health and nothing is lost by being away: a sleepy Dooboo perks straight
 * back up after one pet.
 */
export function doobooMood(lastCaredAt: string | null, now: number = Date.now()): DoobooMood {
  if (!lastCaredAt) return "content";
  const elapsed = now - Date.parse(lastCaredAt);
  if (!Number.isFinite(elapsed)) return "content";
  if (elapsed < 6 * HOUR) return "happy";
  if (elapsed < 48 * HOUR) return "content";
  return "sleepy";
}

export const BOND_TITLES = ["New friend", "Buddy", "Close pal", "Best friend", "Inseparable"] as const;

export function bondTitle(bond: number): string {
  const level = Math.min(BOND_TITLES.length - 1, Math.floor(Math.max(0, bond) / 5));
  return BOND_TITLES[level];
}

/** Caring raises bond at most once per cooldown, so it reflects visits rather than button mashing. */
export const CARE_COOLDOWN_MS = 5 * 60 * 1000;

export function applyCare(dooboo: Dooboo, now: number = Date.now()): Dooboo {
  const last = dooboo.lastCaredAt ? Date.parse(dooboo.lastCaredAt) : NaN;
  const earnsBond = !Number.isFinite(last) || now - last >= CARE_COOLDOWN_MS;
  return {
    ...dooboo,
    bond: earnsBond ? dooboo.bond + 1 : dooboo.bond,
    lastCaredAt: earnsBond ? new Date(now).toISOString() : dooboo.lastCaredAt,
  };
}
