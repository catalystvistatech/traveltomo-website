// What the "Make a quest" screens remember. Plain JSON: it is kept in the
// browser while the owner moves between questions.

export type PickedPlace = { id: string; name: string; imageUrl: string | null };

/** `choice` is one of the ideas, or "other" for the typed prize. */
export type Prize = { choice: string; typed: string };

export type Answers = {
  shopId: string;
  small: Prize;
  big: Prize;
  places: PickedPlace[];
  days: 14 | 30 | 90;
  /** null until the owner changes the suggested name. */
  name: string | null;
  /** "auto" (first place with a photo), "none", "upload", or a place id. */
  photo: string;
  uploadedUrl: string;
  /** Made at the first try and kept, so trying again cannot make a second quest. */
  questId: string;
};

/** The picked place whose photo is used, if the photo comes from a place. */
export function photoPlace({ photo, places }: Answers): PickedPlace | undefined {
  if (photo === "none" || photo === "upload") return undefined;
  return places.find((p) => p.id === photo && p.imageUrl) ?? places.find((p) => p.imageUrl);
}

/** Photo for the quest card in the app. Without one the card is plain blue. */
export function chosenPhoto(answers: Answers): string | null {
  if (answers.photo === "upload") return answers.uploadedUrl || null;
  return photoPlace(answers)?.imageUrl ?? null;
}
