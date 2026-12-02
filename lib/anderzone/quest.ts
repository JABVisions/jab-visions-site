/** The onboarding quest: four small errands that walk a new Ander through the pre-alpha. */

export type QuestStep = { id: string; title: string; hint: string };

export const QUEST_STEPS: QuestStep[] = [
  {
    id: "meet_guide",
    title: "Say hi to B.B.",
    hint: "B.B. is waiting by the bulletin board in the plaza.",
  },
  {
    id: "visit_pod",
    title: "Ride Pod Transit home",
    hint: "Step onto the glowing pad in front of the HOME PODS station.",
  },
  {
    id: "place_furniture",
    title: "Furnish your Home Pod",
    hint: "Open Build Mode in your pod, place something new, and save.",
  },
  {
    id: "adopt_dooboo",
    title: "Adopt a Dooboo",
    hint: "Visit the pink Adoption Center in Anderzone Central.",
  },
];

export type Progress = {
  /** Ids of completed quest steps. */
  done: string[];
};

export const EMPTY_PROGRESS: Progress = { done: [] };

export function normalizeProgress(raw: unknown): Progress {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const valid = new Set(QUEST_STEPS.map((step) => step.id));
  const done = Array.isArray(source.done)
    ? Array.from(new Set(source.done.filter((id): id is string => typeof id === "string" && valid.has(id))))
    : [];
  return { done };
}

export function isStepDone(progress: Progress, id: string): boolean {
  return progress.done.includes(id);
}

/** Returns the same object when the step was already complete, so callers can skip a save. */
export function completeStep(progress: Progress, id: string): Progress {
  if (isStepDone(progress, id) || !QUEST_STEPS.some((step) => step.id === id)) return progress;
  return { done: [...progress.done, id] };
}

export function currentStep(progress: Progress): QuestStep | null {
  return QUEST_STEPS.find((step) => !isStepDone(progress, step.id)) ?? null;
}

export function questComplete(progress: Progress): boolean {
  return currentStep(progress) === null;
}
