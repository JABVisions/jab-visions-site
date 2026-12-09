import type { Color } from "./pixel";

/** ANDERZONE signature palette (Art Bible v1). */
export const PAL = {
  void: 0x120b2e,
  voidDeep: 0x090518,
  violet: 0x7a44ff,
  cyan: 0x3fe0ff,
  signal: 0xd4ff3a,
  pink: 0xff4fd8,
  mint: 0x7dffb0,

  ink: 0x1a1036,
  white: 0xf6f3ff,
  stone: 0x8f8bd0,
  stoneDark: 0x6c66b0,
  slab: 0x3a2f6e,
  grass: 0x3fc98a,
  grassDark: 0x2fae7c,
  sand: 0xf2d79a,
  water: 0x3a7dff,
  wood: 0xc98a5a,
  woodDark: 0x9a6240,
  metal: 0x6f7aa8,
  metalDark: 0x4a5380,
  cream: 0xfff1cf,
  red: 0xff5a6e,
  orange: 0xff9a3a,
  yellow: 0xffd83a,
} satisfies Record<string, Color>;

export const SIGNAL_COLORS: { id: string; label: string; color: Color }[] = [
  { id: "signal", label: "Signal", color: PAL.signal },
  { id: "pink", label: "Pink", color: PAL.pink },
  { id: "cyan", label: "Cyan", color: PAL.cyan },
  { id: "mint", label: "Mint", color: PAL.mint },
  { id: "violet", label: "Violet", color: 0xa884ff },
  { id: "ember", label: "Ember", color: PAL.orange },
];
