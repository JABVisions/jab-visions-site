import type { Color } from "./pixel";

/** 3x5 pixel font for in-world signage. Rows are top to bottom. */
const GLYPHS: Record<string, readonly string[]> = {
  A: ["###", "#.#", "###", "#.#", "#.#"],
  B: ["##.", "#.#", "##.", "#.#", "##."],
  C: ["###", "#..", "#..", "#..", "###"],
  D: ["##.", "#.#", "#.#", "#.#", "##."],
  E: ["###", "#..", "##.", "#..", "###"],
  F: ["###", "#..", "##.", "#..", "#.."],
  G: ["###", "#..", "#.#", "#.#", "###"],
  H: ["#.#", "#.#", "###", "#.#", "#.#"],
  I: ["###", ".#.", ".#.", ".#.", "###"],
  J: ["..#", "..#", "..#", "#.#", "###"],
  K: ["#.#", "#.#", "##.", "#.#", "#.#"],
  L: ["#..", "#..", "#..", "#..", "###"],
  M: ["#.#", "###", "###", "#.#", "#.#"],
  N: ["##.", "#.#", "#.#", "#.#", "#.#"],
  O: ["###", "#.#", "#.#", "#.#", "###"],
  P: ["###", "#.#", "###", "#..", "#.."],
  Q: ["###", "#.#", "#.#", "###", "..#"],
  R: ["##.", "#.#", "##.", "#.#", "#.#"],
  S: ["###", "#..", "###", "..#", "###"],
  T: ["###", ".#.", ".#.", ".#.", ".#."],
  U: ["#.#", "#.#", "#.#", "#.#", "###"],
  V: ["#.#", "#.#", "#.#", "#.#", ".#."],
  W: ["#.#", "#.#", "###", "###", "#.#"],
  X: ["#.#", "#.#", ".#.", "#.#", "#.#"],
  Y: ["#.#", "#.#", ".#.", ".#.", ".#."],
  Z: ["###", "..#", ".#.", "#..", "###"],
  "0": ["###", "#.#", "#.#", "#.#", "###"],
  "1": [".#.", "##.", ".#.", ".#.", "###"],
  "2": ["###", "..#", "###", "#..", "###"],
  "3": ["###", "..#", "###", "..#", "###"],
  "4": ["#.#", "#.#", "###", "..#", "..#"],
  "5": ["###", "#..", "###", "..#", "###"],
  "6": ["###", "#..", "###", "#.#", "###"],
  "7": ["###", "..#", "..#", "..#", "..#"],
  "8": ["###", "#.#", "###", "#.#", "###"],
  "9": ["###", "#.#", "###", "..#", "###"],
  "!": [".#.", ".#.", ".#.", "...", ".#."],
  "?": ["###", "..#", ".#.", "...", ".#."],
  "-": ["...", "...", "###", "...", "..."],
  ".": ["...", "...", "...", "...", ".#."],
  " ": ["...", "...", "...", "...", "..."],
};

export const GLYPH_W = 3;
export const GLYPH_H = 5;

export function textWidth(text: string): number {
  return text.length === 0 ? 0 : text.length * (GLYPH_W + 1) - 1;
}

/** True when the pixel at (x, y), measured from the text's top-left, is lit. */
export function textPixel(text: string, x: number, y: number): boolean {
  if (y < 0 || y >= GLYPH_H || x < 0) return false;
  const index = Math.floor(x / (GLYPH_W + 1));
  const column = x - index * (GLYPH_W + 1);
  if (index >= text.length || column >= GLYPH_W) return false;
  const glyph = GLYPHS[text[index].toUpperCase()];
  return glyph ? glyph[y][column] === "#" : false;
}

/**
 * Face shader that prints text on a wall. (u, v) follow the face convention:
 * u runs left to right, v is height above the face's base.
 */
export function signText(
  text: string,
  color: Color,
  left: number,
  baseline: number
): (u: number, v: number) => Color | null {
  return (u, v) => {
    const x = Math.floor(u) - left;
    const y = GLYPH_H - 1 - (Math.floor(v) - baseline);
    return textPixel(text, x, y) ? color : null;
  };
}
