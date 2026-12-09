/**
 * The Ander: a Board user's playable character. Appearance is a small bag of
 * option ids so it can be stored as JSON, sent to other players, and rendered
 * by layering sprite parts on one shared coordinate system.
 */

export type Swatch = { id: string; label: string; color: number };

export const SKIN_TONES: Swatch[] = [
  { id: "porcelain", label: "Porcelain", color: 0xffe2c8 },
  { id: "peach", label: "Peach", color: 0xf7c9a0 },
  { id: "honey", label: "Honey", color: 0xe0a676 },
  { id: "amber", label: "Amber", color: 0xc68656 },
  { id: "chestnut", label: "Chestnut", color: 0x9a6240 },
  { id: "umber", label: "Umber", color: 0x6e4530 },
  { id: "lilac", label: "Lilac", color: 0xc9b0ff },
  { id: "seafoam", label: "Seafoam", color: 0xa8f0d0 },
];

export const HAIR_COLORS: Swatch[] = [
  { id: "ink", label: "Ink", color: 0x2e2640 },
  { id: "brown", label: "Brown", color: 0x6b4226 },
  { id: "auburn", label: "Auburn", color: 0xa8502d },
  { id: "blonde", label: "Blonde", color: 0xf2d16b },
  { id: "snow", label: "Snow", color: 0xeeeeff },
  { id: "pink", label: "Pink", color: 0xff6fc8 },
  { id: "cyan", label: "Cyan", color: 0x3fd0ff },
  { id: "violet", label: "Violet", color: 0x8a5cff },
  { id: "mint", label: "Mint", color: 0x6fe8b0 },
  { id: "red", label: "Red", color: 0xe8423a },
];

export const CLOTH_COLORS: Swatch[] = [
  { id: "white", label: "White", color: 0xf2f0ff },
  { id: "ink", label: "Ink", color: 0x2e2a4a },
  { id: "red", label: "Red", color: 0xf0505a },
  { id: "orange", label: "Orange", color: 0xff9a3a },
  { id: "yellow", label: "Yellow", color: 0xffd83a },
  { id: "signal", label: "Signal", color: 0xb8e62e },
  { id: "mint", label: "Mint", color: 0x5fe0a0 },
  { id: "cyan", label: "Cyan", color: 0x3fc8ea },
  { id: "blue", label: "Blue", color: 0x4a6ae8 },
  { id: "violet", label: "Violet", color: 0x8a5cff },
  { id: "pink", label: "Pink", color: 0xff6fc8 },
  { id: "brown", label: "Brown", color: 0x8a5a44 },
];

export type Option = { id: string; label: string };

export const HAIR_STYLES: Option[] = [
  { id: "short", label: "Short" },
  { id: "spiky", label: "Spiky" },
  { id: "bob", label: "Bob" },
  { id: "long", label: "Long" },
  { id: "puffs", label: "Puffs" },
  { id: "curly", label: "Curly" },
  { id: "mohawk", label: "Mohawk" },
  { id: "ponytail", label: "Ponytail" },
  { id: "none", label: "Bald" },
];

export const EYE_STYLES: Option[] = [
  { id: "classic", label: "Classic" },
  { id: "wide", label: "Wide" },
  { id: "sparkle", label: "Sparkle" },
  { id: "sleepy", label: "Sleepy" },
  { id: "happy", label: "Happy" },
];

export const TOP_STYLES: Option[] = [
  { id: "tee", label: "Tee" },
  { id: "hoodie", label: "Hoodie" },
  { id: "jacket", label: "Jacket" },
  { id: "stripes", label: "Stripes" },
  { id: "suit", label: "Zone Suit" },
  { id: "dress", label: "Dress" },
];

export const BOTTOM_STYLES: Option[] = [
  { id: "pants", label: "Pants" },
  { id: "shorts", label: "Shorts" },
  { id: "skirt", label: "Skirt" },
];

export const HAT_STYLES: Option[] = [
  { id: "none", label: "None" },
  { id: "cap", label: "Cap" },
  { id: "beanie", label: "Beanie" },
  { id: "headphones", label: "Headset" },
  { id: "helmet", label: "Bubble Helm" },
];

export const ACCESSORIES: Option[] = [
  { id: "none", label: "None" },
  { id: "glasses", label: "Glasses" },
  { id: "backpack", label: "Backpack" },
  { id: "scarf", label: "Scarf" },
];

export const SIGNAL_IDS = ["signal", "pink", "cyan", "mint", "violet", "ember"] as const;

export type Appearance = {
  skin: string;
  hair: string;
  hairColor: string;
  eyes: string;
  top: string;
  topColor: string;
  bottom: string;
  bottomColor: string;
  shoeColor: string;
  hat: string;
  hatColor: string;
  accessory: string;
  accessoryColor: string;
  /** Colour of the antenna light every Ander carries. */
  signal: string;
};

export const DEFAULT_APPEARANCE: Appearance = {
  skin: "peach",
  hair: "short",
  hairColor: "ink",
  eyes: "classic",
  top: "tee",
  topColor: "cyan",
  bottom: "pants",
  bottomColor: "ink",
  shoeColor: "white",
  hat: "none",
  hatColor: "pink",
  accessory: "none",
  accessoryColor: "violet",
  signal: "signal",
};

const FIELD_OPTIONS: Record<keyof Appearance, readonly string[]> = {
  skin: SKIN_TONES.map((s) => s.id),
  hair: HAIR_STYLES.map((s) => s.id),
  hairColor: HAIR_COLORS.map((s) => s.id),
  eyes: EYE_STYLES.map((s) => s.id),
  top: TOP_STYLES.map((s) => s.id),
  topColor: CLOTH_COLORS.map((s) => s.id),
  bottom: BOTTOM_STYLES.map((s) => s.id),
  bottomColor: CLOTH_COLORS.map((s) => s.id),
  shoeColor: CLOTH_COLORS.map((s) => s.id),
  hat: HAT_STYLES.map((s) => s.id),
  hatColor: CLOTH_COLORS.map((s) => s.id),
  accessory: ACCESSORIES.map((s) => s.id),
  accessoryColor: CLOTH_COLORS.map((s) => s.id),
  signal: SIGNAL_IDS,
};

/**
 * Coerce anything (saved JSON, a payload from another player) into a valid
 * appearance. Unknown or missing fields fall back to the default, so a bad
 * value can never break rendering.
 */
export function normalizeAppearance(raw: unknown): Appearance {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = { ...DEFAULT_APPEARANCE };
  for (const key of Object.keys(FIELD_OPTIONS) as (keyof Appearance)[]) {
    const value = source[key];
    if (typeof value === "string" && FIELD_OPTIONS[key].includes(value)) out[key] = value;
  }
  return out;
}

export function appearanceKey(appearance: Appearance): string {
  return (Object.keys(FIELD_OPTIONS) as (keyof Appearance)[]).map((key) => appearance[key]).join("|");
}

function pick<T>(list: readonly T[], random: () => number): T {
  return list[Math.floor(random() * list.length)];
}

export function randomAppearance(random: () => number = Math.random): Appearance {
  return {
    skin: pick(FIELD_OPTIONS.skin, random),
    hair: pick(FIELD_OPTIONS.hair, random),
    hairColor: pick(FIELD_OPTIONS.hairColor, random),
    eyes: pick(FIELD_OPTIONS.eyes, random),
    top: pick(FIELD_OPTIONS.top, random),
    topColor: pick(FIELD_OPTIONS.topColor, random),
    bottom: pick(FIELD_OPTIONS.bottom, random),
    bottomColor: pick(FIELD_OPTIONS.bottomColor, random),
    shoeColor: pick(FIELD_OPTIONS.shoeColor, random),
    hat: random() < 0.5 ? "none" : pick(FIELD_OPTIONS.hat, random),
    hatColor: pick(FIELD_OPTIONS.hatColor, random),
    accessory: random() < 0.5 ? "none" : pick(FIELD_OPTIONS.accessory, random),
    accessoryColor: pick(FIELD_OPTIONS.accessoryColor, random),
    signal: pick(FIELD_OPTIONS.signal, random),
  };
}

export function swatchColor(list: Swatch[], id: string): number {
  return (list.find((s) => s.id === id) ?? list[0]).color;
}
