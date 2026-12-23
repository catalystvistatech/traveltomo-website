// The words we write for a place, and how to tell them from the owner's own.
// createQuestWithWizard (lib/actions/questWizard.ts) writes "Visit {name}" and
// "Snap a photo at {name} to prove you were there."

const OUR_TASKS = [
  /^(?:Take a photo at (.+) to show that|Snap a photo at (.+) to prove) you were there\.$/,
  /^Go to (.+) and follow the steps in the app\.$/,
];

/** What travelers do at a place. `proof` is the place's verification_type. */
export function taskFor(name: string, proof: string): string {
  const text =
    proof === "photo_upload"
      ? `Take a photo at ${name} to show that you were there.`
      : `Go to ${name} and follow the steps in the app.`;
  return text.slice(0, 500);
}

/** The place named in a task we wrote. Undefined when the owner wrote it. */
function nameInTask(description: string): string | undefined {
  for (const task of OUR_TASKS) {
    const found = task.exec(description);
    if (found) return found[1] ?? found[2];
  }
}

type Words = { title: string; description: string; instructions: string };

/**
 * New words after another place is chosen. `ours` can be replaced at once;
 * `theirs` lists what the owner wrote, so ask before using `all`.
 */
export function wordsForNewPlace(
  old: Words,
  name: string,
  proof: string
): { all: Words; ours: Partial<Words>; theirs: string[] } {
  const oldName = nameInTask(old.description);
  // The same place again, perhaps to put its pin back.
  if (oldName === name) return { all: old, ours: {}, theirs: [] };

  const all: Words = {
    title: (/^visit\s/i.test(old.title) ? `Visit ${name}` : name).slice(0, 120),
    description: taskFor(name, proof),
    instructions: "",
  };
  const ours: Partial<Words> = {};
  const theirs: string[] = [];

  const ourTitles = oldName ? [oldName, `Visit ${oldName}`].map((title) => title.slice(0, 120)) : [];
  if (!old.title.trim() || ourTitles.includes(old.title)) ours.title = all.title;
  else if (old.title !== all.title) theirs.push(old.title);

  if (!old.description.trim() || oldName) ours.description = all.description;
  else theirs.push(old.description);

  // Never written by us, and not shown on the form.
  if (old.instructions.trim()) theirs.push(old.instructions);

  return { all, ours, theirs };
}
