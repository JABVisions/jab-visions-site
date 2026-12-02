import { bondTitle, doobooMood, varietyOf, DOOBOO_VARIETIES, type Dooboo } from "./dooboo";
import { currentStep, isStepDone, type Progress } from "./quest";

/** What the NPCs say. Kept apart from the UI so the words are easy to find and change. */

export type Speech = { speaker: string; lines: string[] };

export function guideSpeech(progress: Progress, dooboo: Dooboo | null, playerName: string): Speech {
  const speaker = "B.B.";
  if (!isStepDone(progress, "meet_guide")) {
    return {
      speaker,
      lines: [
        `Signal received! Welcome to Anderzone Central, ${playerName}. I'm B.B., your Board Buddy.`,
        "This plaza is the middle of everything. The gates along Transit Row lead to five regions that are still being built.",
        "First things first: every Ander gets a Home Pod. Step onto the glowing pad by the HOME PODS station to ride home.",
      ],
    };
  }
  const step = currentStep(progress);
  if (step?.id === "visit_pod") {
    return { speaker, lines: ["Your Home Pod is waiting. The Pod Transit pad is just west of the Signal Beacon. Step on and it will take you."] };
  }
  if (step?.id === "place_furniture") {
    return {
      speaker,
      lines: [
        "Seen your pod? It's a bit bare. Head back in and press Build.",
        "Pick any piece from the catalog, drag it where you like, and press Save. Every piece is free while we're in pre-alpha.",
      ],
    };
  }
  if (step?.id === "adopt_dooboo") {
    return {
      speaker,
      lines: [
        "One more thing. See the pink building east of the Beacon? That's the Dooboo Adoption Center.",
        "Dooboos are small, furry and slightly chaotic. One of them is waiting to follow you everywhere.",
      ],
    };
  }
  return {
    speaker,
    lines: dooboo
      ? [
          `Look at you two. ${dooboo.name} suits you.`,
          "That's the welcome tour done. More of the Anderzone opens up soon, so keep an eye on the bulletin board.",
        ]
      : ["That's the welcome tour done. More of the Anderzone opens up soon, so keep an eye on the bulletin board."],
  };
}

export function caretakerSpeech(dooboo: Dooboo | null): Speech {
  const speaker = "Nana Dew";
  if (!dooboo) {
    return {
      speaker,
      lines: [
        "Welcome to the Adoption Center, dear. Every Dooboo here is looking for an Ander of its own.",
        "Walk up to a nest and say hello. When one feels right, give it a name and it's yours. First adoption is always free.",
        "Dooboos never get sick and never run away. If you're gone a while, yours will simply nap until you're back.",
      ],
    };
  }
  const mood = doobooMood(dooboo.lastCaredAt);
  const moodLine =
    mood === "happy"
      ? `${dooboo.name} is positively glowing. You've been looking after them.`
      : mood === "sleepy"
        ? `${dooboo.name} has been napping. A little attention and they'll perk right up.`
        : `${dooboo.name} looks content.`;
  return {
    speaker,
    lines: [moodLine, `You two are "${bondTitle(dooboo.bond)}" by my book. Pet, play or share a treat to grow closer.`],
  };
}

/** What a nest says when the player already has a Dooboo. */
export function nestSpeech(varietyId: string, dooboo: Dooboo): Speech {
  const variety = DOOBOO_VARIETIES.find((entry) => entry.id === varietyId) ?? DOOBOO_VARIETIES[0];
  const same = varietyOf(dooboo.traits).id === variety.id;
  return {
    speaker: variety.name,
    lines: [
      same
        ? `The ${variety.name} chirps at ${dooboo.name} like an old friend.`
        : `The ${variety.name} sniffs at ${dooboo.name}, then at you. ${variety.personality}, this one.`,
      "You can look after one Dooboo for now. More room for friends is on the way.",
    ],
  };
}
