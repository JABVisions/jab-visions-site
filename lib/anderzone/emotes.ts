/** Emotes are the only way players talk to each other in the pre-alpha: there is no free-text chat. */
export const EMOTES = [
  { id: "wave", label: "Wave" },
  { id: "heart", label: "Heart" },
  { id: "laugh", label: "Laugh" },
  { id: "wow", label: "Wow" },
  { id: "music", label: "Vibe" },
  { id: "zzz", label: "Sleepy" },
] as const;

export type EmoteId = (typeof EMOTES)[number]["id"];

export function isEmoteId(value: unknown): value is EmoteId {
  return EMOTES.some((emote) => emote.id === value);
}

/** How long an emote bubble stays up, and the shortest gap between two emotes from one player. */
export const EMOTE_SHOW_MS = 2600;
export const EMOTE_COOLDOWN_MS = 900;
