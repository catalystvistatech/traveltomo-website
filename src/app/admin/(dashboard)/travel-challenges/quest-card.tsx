"use client";

// Parts shared by the Quests list and the quest page: what state a quest is in,
// its one next step, its card in the list, and the form for its details.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ImagePlus, Trophy } from "lucide-react";
import {
  ConfirmDialog,
  Field,
  FieldError,
  MoreOptions,
  NO_CONNECTION,
  PrimaryButton,
  PrimaryLink,
  SecondaryButton,
  SecondaryLink,
  tryAction,
} from "@/components/dashboard/merchant-ui";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  uploadTravelChallengeCover,
  type listMerchantLibraryRewards,
} from "@/lib/actions/travelChallenges";
import { manilaToday, QUEST_END_RULE_MESSAGE, questHasEnd, questState } from "@/lib/quest-window";
import { PHOTO_ERROR, shrinkImage } from "@/lib/shrink-image";
import { cn } from "@/lib/utils";
import { TRAVEL_CHALLENGE_STOP_COUNT } from "@/lib/validations/marketplace";

export type Rec = Record<string, unknown>;
export type SavedPrize = Awaited<ReturnType<typeof listMerchantLibraryRewards>>[number];
export type Shop = { id: string; name: string; verification_status: string };

/** Toasts carry results that are easy to miss, so they stay longer than usual. */
export const LONG_TOAST = { duration: 10_000 };

export const INPUT = "min-h-12 scheme-dark border-zinc-600 bg-zinc-800 text-base text-white";
/** A phone shows its own large list for a plain <select>. */
export const SELECT =
  "block min-h-12 w-full min-w-0 scheme-dark rounded-lg border border-zinc-600 bg-zinc-800 px-3 py-2 text-base text-white";

export function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** "2027-01-22" as "January 22, 2027". */
export function longDate(ymd: string) {
  return new Date(`${ymd}T00:00:00+08:00`).toLocaleDateString("en-PH", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "Asia/Manila",
  });
}

/** The last day offered at first: a good length for most shops. */
export function inThirtyDays() {
  return manilaToday(new Date(Date.now() + 30 * 86_400_000));
}

// ─── State of a quest ──────────────────────────────────────────────────────

/** The winner cap, if every winner spot is taken; otherwise null. */
export function filledWinnerCap(rec: Rec): number | null {
  const cap = rec.max_total_completions as number | null;
  const winners = (rec.current_total_completions as number | null) ?? 0;
  return cap != null && winners >= cap ? cap : null;
}

/** The one thing to do next. `null` means there is nothing to do. */
export type QuestNext = "places" | "dates" | "start" | "show" | "winners" | "again" | "visits" | null;

const GREY = "bg-zinc-700 text-zinc-100";
const GREEN = "bg-green-600/25 text-green-200";
const YELLOW = "bg-amber-600/25 text-amber-200";
const BLUE = "bg-sky-600/25 text-sky-200";

/**
 * Says in plain words what state a quest is in, and what to do next.
 * `hidden` is how many places of a live quest travelers cannot see.
 */
export function describeQuest(
  rec: Rec,
  { places, hidden = 0 }: { places: number; hidden?: number }
): { label: string; color: string; line: string; next: QuestNext; missing: number } {
  const status = (rec.status as string | null) ?? "draft";
  const start = (rec.date_range_start as string | null) ?? null;
  const end = (rec.date_range_end as string | null) ?? null;
  const cap = (rec.max_total_completions as number | null) ?? null;
  const today = manilaToday();
  const state = questState({ status, date_range_start: start, date_range_end: end }, today);
  const missing = Math.max(TRAVEL_CHALLENGE_STOP_COUNT - places, 0);
  const addMore = `Add ${missing} more place${missing === 1 ? "" : "s"}`;

  if (status === "draft" || status === "rejected") {
    const unfinished = { label: "Not finished", color: GREY, missing };
    if (missing > 0) {
      return { ...unfinished, line: `${addMore} to finish this quest. Travelers cannot see it yet.`, next: "places" };
    }
    if (!questHasEnd({ date_range_end: end, max_total_completions: cap })) {
      return { ...unfinished, line: "Choose the last day. Travelers cannot see this quest yet.", next: "dates" };
    }
    if (end && end < today) {
      return { ...unfinished, line: "The last day has passed. Choose a new last day.", next: "dates" };
    }
    return { ...unfinished, line: "Ready to start. Travelers cannot see it yet.", next: "start" };
  }

  if (state === "ended") {
    const filled = filledWinnerCap(rec);
    const line =
      filled != null
        ? `This quest has ended. All ${filled} winners have finished.`
        : `This quest ended${end ? ` on ${longDate(end)}` : ""}. Travelers cannot see it.`;
    return {
      label: "Ended",
      color: YELLOW,
      line: missing > 0 ? `${line} ${addMore} to run it again.` : line,
      next: missing > 0 ? "places" : filled != null ? "winners" : "again",
      missing,
    };
  }

  if (state === "playable" || state === "not_started") {
    const playable = state === "playable";
    let line = "Travelers can play this now.";
    if (!playable && start) {
      line = `Travelers can play this from ${longDate(start)}${end ? ` to ${longDate(end)}` : ""}.`;
    } else if (end) {
      line = `Travelers can play this until ${longDate(end)}.`;
    } else if (cap) {
      line = `Travelers can play this until ${cap} of them finish.`;
    }
    if (missing > 0) line += ` It needs ${plural(missing, "more place")}.`;
    else if (hidden > 0) line += ` But they cannot see ${plural(hidden, "place")} yet.`;
    return {
      label: playable ? "On" : "Starts later",
      color: playable ? GREEN : BLUE,
      line,
      next: missing > 0 ? "places" : hidden > 0 ? "show" : playable ? "visits" : null,
      missing,
    };
  }

  const other: Record<string, { label: string; line: string }> = {
    pending_review: {
      label: "Being checked",
      line: "We are checking this quest. You do not need to do anything now.",
    },
    paused: { label: "Paused", line: "This quest is paused. Travelers cannot see it." },
    deleted: {
      label: "In the Trash",
      line: "This quest is in the Trash. To put it back, open More options at the bottom of the Quests page.",
    },
  };
  return {
    ...(other[status] ?? { label: "Off", line: "Travelers cannot see this quest now." }),
    color: GREY,
    next: null,
    missing,
  };
}

// ─── Card in the list ──────────────────────────────────────────────────────

/** One quest: what it is, whether travelers can play it, and its next step. */
export function QuestCard({
  rec,
  onSaveCopy,
  onTrash,
}: {
  rec: Rec;
  /** Returns a sentence if the copy could not be saved. */
  onSaveCopy: () => Promise<string | undefined>;
  onTrash: () => void;
}) {
  const [copy, setCopy] = useState<{ busy?: boolean; saved?: boolean; error?: string }>({});
  const places = (rec.challenges as { count: number }[] | undefined)?.[0]?.count ?? 0;
  const { label, color, line, next, missing } = describeQuest(rec, { places });
  const title = rec.title as string;
  const href = `/admin/travel-challenges/${rec.id as string}`;
  const bigPrize = (rec.big_reward_title as string | null)?.trim();
  const cover = rec.cover_url as string | null;

  const buttons: Partial<Record<NonNullable<QuestNext>, string>> = {
    places: `Add ${plural(missing, "more place")}`,
    dates: "Choose the last day",
    start: "Check and start",
    winners: "Allow more winners",
    again: "Run it again",
  };
  const button = next ? buttons[next] : undefined;

  return (
    <article className="space-y-4 rounded-xl border border-zinc-700 bg-zinc-900 p-4">
      <Link href={href} className="flex min-w-0 items-start gap-4 rounded-lg">
        <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-zinc-800 sm:size-20">
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={cover} alt="" className="h-full w-full object-cover" />
          ) : (
            <Trophy className="size-8 text-zinc-500" aria-hidden />
          )}
        </span>
        <span className="min-w-0 flex-1 space-y-2">
          <span className="block text-lg leading-snug font-semibold break-words text-white">{title}</span>
          <StatusPill label={label} color={color} />
        </span>
      </Link>

      <div className="space-y-1 text-base break-words text-zinc-200">
        <p>{line}</p>
        {bigPrize && <p>Big prize: {bigPrize}</p>}
      </div>

      {button ? (
        <PrimaryLink href={href} aria-label={`${button}: ${title}`}>
          {button}
        </PrimaryLink>
      ) : (
        <SecondaryLink href={href} aria-label={`See this quest: ${title}`}>
          See this quest
        </SecondaryLink>
      )}

      <MoreOptions>
        <SecondaryButton
          pending={copy.busy}
          onClick={async () => {
            setCopy({ busy: true });
            const error = await onSaveCopy();
            setCopy(error ? { error } : { saved: true });
          }}
        >
          Save a copy
        </SecondaryButton>
        <p role="status" className="text-base text-green-300 empty:hidden">
          {copy.saved && "Saved. To use it, open More options at the bottom of this page."}
        </p>
        <FieldError>{copy.error}</FieldError>
        <SecondaryButton onClick={onTrash}>Move to Trash</SecondaryButton>
      </MoreOptions>
    </article>
  );
}

export function StatusPill({ label, color }: { label: string; color: string }) {
  return (
    <span className={cn("inline-block rounded-full px-3 py-0.5 text-base font-semibold", color)}>{label}</span>
  );
}

// ─── Asking first ──────────────────────────────────────────────────────────

type Question = {
  title: string;
  description?: React.ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** Returns a sentence to show if it did not work. */
  run: () => Promise<string | void>;
};

/** One dialog for every "are you sure" on a page. Put `dialog` on the page. */
export function useAsk() {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  return {
    ask(next: Question) {
      setQuestion(next);
      setOpen(true);
    },
    dialog: question && (
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={question.title}
        description={question.description}
        confirmLabel={question.confirmLabel}
        cancelLabel={question.cancelLabel}
        onConfirm={question.run}
      />
    ),
  };
}

// ─── Forms ─────────────────────────────────────────────────────────────────

/** Heading of a form that replaces the page. Takes focus when the form opens. */
export function FormHeading({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <h1
      ref={ref}
      tabIndex={-1}
      className="text-2xl leading-tight font-bold break-words text-white outline-none sm:text-3xl"
    >
      {children}
    </h1>
  );
}

/** One sentence per field, by field name. `_form` is about the whole form. */
export type FormErrors = Record<string, string | undefined>;

/** Turns what a server action returned in `error` into one sentence per field. */
export function readErrors(error: unknown): FormErrors {
  if (typeof error === "string") return { _form: error };
  const errors: FormErrors = {};
  for (const [name, value] of Object.entries((error ?? {}) as Rec)) {
    const text = Array.isArray(value) ? value[0] : value;
    if (typeof text !== "string") continue;
    errors[name] =
      text === QUEST_END_RULE_MESSAGE
        ? "Choose the last day. Or type how many travelers can win, under More options."
        : text;
  }
  return Object.keys(errors).length > 0 ? errors : { _form: "This was not saved. Please try again." };
}

/** The sentence beside the Save button, including errors of fields not on the form. */
export function bottomError(errors: FormErrors, shown: readonly string[]): string | undefined {
  const names = Object.keys(errors).filter((name) => errors[name]);
  if (names.length === 0) return undefined;
  const notShown = names.find((name) => !shown.includes(name));
  return errors._form ?? (notShown ? errors[notShown] : "Not saved yet. Please fix the answers marked in red.");
}

/** Moves to the first field with an error after each failed save. */
export function useFocusFirstError(errors: FormErrors) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);
  return ref;
}

/** True for a whole number from `min` to `max`. */
export function isWholeNumber(text: string, min: number, max = Infinity) {
  const n = Number(text);
  return Number.isInteger(n) && n >= min && n <= max;
}

export type PrizeType = "percentage" | "fixed" | "freebie";

/** What kind of prize it is, and how much for the two discounts. */
export function PrizeKind({
  kind,
  value,
  onChange,
  kindError,
  valueError,
}: {
  kind: PrizeType | "";
  value: string;
  onChange: (change: { kind: PrizeType | ""; value: string }) => void;
  kindError?: string;
  valueError?: string;
}) {
  return (
    <>
      <Field label="What kind of prize is it?" error={kindError}>
        {(props) => (
          <select
            {...props}
            value={kind}
            onChange={(e) => {
              const next = e.target.value as PrizeType | "";
              onChange({ kind: next, value: next === "freebie" ? "" : value });
            }}
            className={SELECT}
          >
            {kind === "" && <option value="">Choose one</option>}
            <option value="freebie">Free item</option>
            <option value="percentage">Percent off (%)</option>
            <option value="fixed">Pesos off (₱)</option>
          </select>
        )}
      </Field>
      {(kind === "percentage" || kind === "fixed") && (
        <Field
          label={kind === "percentage" ? "How many percent off?" : "How many pesos off?"}
          error={valueError}
        >
          {(props) => (
            <Input
              {...props}
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={value}
              onChange={(e) => onChange({ kind, value: e.target.value })}
              className={INPUT}
            />
          )}
        </Field>
      )}
    </>
  );
}

function CoverPhoto({
  url,
  onChange,
  uploading,
  onUploading,
}: {
  url: string;
  onChange: (url: string) => void;
  uploading: boolean;
  onUploading: (uploading: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>();

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Lets the owner choose the same photo again after an error.
    e.target.value = "";
    if (!file) return;
    setError(undefined);
    onUploading(true);
    try {
      const data = new FormData();
      data.append("file", await shrinkImage(file));
      const r = await tryAction(() => uploadTravelChallengeCover(data));
      if ("url" in r && r.url) onChange(r.url);
      else setError(("error" in r && r.error) || NO_CONNECTION);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : PHOTO_ERROR);
    } finally {
      onUploading(false);
    }
  }

  return (
    <div role="group" aria-label="Photo" className="space-y-3">
      <div>
        <p className="text-base font-semibold text-white">Photo</p>
        <p className="text-base text-zinc-300">Travelers see this photo first.</p>
      </div>
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt="The photo travelers will see"
          className="h-48 w-full rounded-lg border border-zinc-600 object-cover"
        />
      )}
      <input ref={inputRef} type="file" accept="image/*" onChange={upload} className="hidden" />
      <SecondaryButton
        pending={uploading}
        pendingLabel="Sending your photo…"
        onClick={() => inputRef.current?.click()}
      >
        <ImagePlus className="size-5" aria-hidden />
        {url ? "Choose another photo" : "Choose a photo"}
      </SecondaryButton>
      {url && !uploading && <SecondaryButton onClick={() => onChange("")}>Remove this photo</SecondaryButton>}
      <FieldError>{error}</FieldError>
    </div>
  );
}

export type QuestValues = {
  title: string;
  description: string;
  cover_url: string;
  business_id: string;
  completion_mode: "all";
  date_range_start: string;
  date_range_end: string;
  max_total_completions: string;
  big_reward_source: "library" | "custom";
  big_reward_reward_id: string;
  big_reward_save_to_library: boolean;
  big_reward_title: string;
  big_reward_description: string;
  big_reward_discount_type: PrizeType | "";
  big_reward_discount_value: string;
};

/**
 * A quest as form values; `{}` gives an empty form. Saving overwrites the whole
 * quest, so every value the action writes must be here.
 */
export function questValues(rec: Rec): QuestValues {
  const text = (name: string) => (rec[name] == null ? "" : String(rec[name]));
  return {
    title: text("title"),
    description: text("description"),
    cover_url: text("cover_url"),
    business_id: text("business_id"),
    // The server always requires every place (see challenge-progress.ts).
    completion_mode: "all",
    date_range_start: text("date_range_start"),
    date_range_end: text("date_range_end"),
    max_total_completions: text("max_total_completions"),
    big_reward_source: "custom",
    big_reward_reward_id: "",
    big_reward_save_to_library: false,
    big_reward_title: text("big_reward_title"),
    big_reward_description: text("big_reward_description"),
    big_reward_discount_type: text("big_reward_discount_type") as PrizeType | "",
    big_reward_discount_value: text("big_reward_discount_value"),
  };
}

function checkQuest(form: QuestValues): FormErrors {
  const errors: FormErrors = {};
  if (form.title.trim().length < 3) errors.title = "Type a name with 3 letters or more.";
  if (form.max_total_completions && !isWholeNumber(form.max_total_completions, 1)) {
    errors.max_total_completions = "Type a whole number, 1 or more.";
  }
  if (!form.date_range_end && !form.max_total_completions) {
    errors.date_range_end = "Choose the last day.";
  } else if (form.date_range_end && form.date_range_start > form.date_range_end) {
    errors.date_range_end = "The last day cannot be before the first day.";
  }
  return errors;
}

const QUEST_MORE = [
  "date_range_start",
  "max_total_completions",
  "description",
  "big_reward_description",
  "big_reward_reward_id",
];
const QUEST_SHOWN = [
  "title",
  "business_id",
  "date_range_end",
  "big_reward_title",
  "big_reward_discount_type",
  "big_reward_discount_value",
  ...QUEST_MORE,
];

/** Everything about a quest except its places. */
export function QuestForm({
  initial,
  shops = [],
  savedPrizes,
  saveLabel,
  onSave,
  onCancel,
}: {
  initial: QuestValues;
  /** Asks which shop, when there is more than one. */
  shops?: Shop[];
  savedPrizes: SavedPrize[];
  saveLabel: string;
  /**
   * Gets what the server action expects, and an id that stays the same when the
   * owner tries again. After a success the button keeps waiting, so close the
   * form or open another page.
   */
  onSave: (payload: Rec, newId: string | undefined) => Promise<{ error: unknown } | { success: boolean }>;
  onCancel: () => void;
}) {
  const [form, setForm] = useState(initial);
  // Missing only on a page opened without https; the server then makes the id.
  const [newId] = useState(() => crypto.randomUUID?.());
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const formRef = useFocusFirstError(errors);

  const set = (change: Partial<QuestValues>) => setForm((f) => ({ ...f, ...change }));
  // The server copies a saved prize as it is, so a changed one is no longer it.
  const setPrize = (change: Partial<QuestValues>) =>
    set({ ...change, big_reward_source: "custom", big_reward_reward_id: "" });

  const text = (name: "title" | "date_range_start" | "date_range_end" | "max_total_completions") => ({
    value: form[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ [name]: e.target.value }),
    className: INPUT,
  });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (uploading) {
      setErrors({ _form: "Your photo is still being sent. Please wait, then try again." });
      return;
    }
    const problems = checkQuest(form);
    if (Object.keys(problems).length > 0) {
      setErrors(problems);
      return;
    }
    setErrors({});
    setSaving(true);
    const r = await tryAction(() =>
      onSave(
        {
          ...form,
          max_total_completions: form.max_total_completions ? Number(form.max_total_completions) : undefined,
          big_reward_discount_value: form.big_reward_discount_value
            ? parseFloat(form.big_reward_discount_value)
            : undefined,
          big_reward_discount_type: form.big_reward_discount_type || undefined,
          big_reward_reward_id: form.big_reward_reward_id || undefined,
        },
        newId
      )
    );
    if ("error" in r) {
      setErrors(readErrors(r.error));
      setSaving(false);
    }
  }

  return (
    <form ref={formRef} noValidate onSubmit={save} className="space-y-6">
      <Field label="Quest name" error={errors.title}>
        {(props) => <Input {...props} {...text("title")} maxLength={120} />}
      </Field>

      {shops.length > 1 && (
        <Field
          label="Which shop is this for?"
          help="Travelers get every prize at this shop."
          error={errors.business_id}
        >
          {(props) => (
            <select
              {...props}
              value={form.business_id}
              onChange={(e) => set({ business_id: e.target.value })}
              className={SELECT}
            >
              {form.business_id === "" && <option value="">Choose a shop</option>}
              {shops.map((shop) => (
                <option key={shop.id} value={shop.id}>
                  {shop.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}

      <CoverPhoto
        url={form.cover_url}
        onChange={(cover_url) => set({ cover_url })}
        uploading={uploading}
        onUploading={setUploading}
      />

      <Field
        label="Last day"
        // The date box follows the phone's own format, so say the date in words.
        help={form.date_range_end ? `Travelers can play until ${longDate(form.date_range_end)}.` : undefined}
        error={errors.date_range_end}
      >
        {(props) => <Input {...props} {...text("date_range_end")} type="date" />}
      </Field>

      <Field
        label={`What is the big prize for visiting all ${TRAVEL_CHALLENGE_STOP_COUNT} places?`}
        error={errors.big_reward_title}
      >
        {(props) => (
          <Input
            {...props}
            value={form.big_reward_title}
            onChange={(e) => setPrize({ big_reward_title: e.target.value })}
            maxLength={100}
            placeholder="Free meal"
            className={INPUT}
          />
        )}
      </Field>
      <PrizeKind
        kind={form.big_reward_discount_type}
        value={form.big_reward_discount_value}
        onChange={({ kind, value }) =>
          setPrize({ big_reward_discount_type: kind, big_reward_discount_value: value })
        }
        kindError={errors.big_reward_discount_type}
        valueError={errors.big_reward_discount_value}
      />

      <MoreOptions reveal={QUEST_MORE.some((name) => errors[name])}>
        <Field label="First day" error={errors.date_range_start}>
          {(props) => <Input {...props} {...text("date_range_start")} type="date" />}
        </Field>
        <Field
          label="How many travelers can win?"
          help="The quest ends when this many travelers finish. Leave it empty for no limit."
          error={errors.max_total_completions}
        >
          {(props) => (
            <Input {...props} {...text("max_total_completions")} type="number" min={1} inputMode="numeric" />
          )}
        </Field>
        <Field label="About this quest" error={errors.description}>
          {(props) => (
            <Textarea
              {...props}
              rows={3}
              maxLength={500}
              value={form.description}
              onChange={(e) => set({ description: e.target.value })}
              className={INPUT}
            />
          )}
        </Field>
        {savedPrizes.length > 0 && (
          <Field
            label="Use one of my saved prizes"
            help="This changes the big prize above."
            error={errors.big_reward_reward_id}
          >
            {(props) => (
              <select
                {...props}
                value={form.big_reward_reward_id}
                onChange={(e) => {
                  const prize = savedPrizes.find((p) => p.id === e.target.value);
                  if (!prize) return setPrize({});
                  set({
                    big_reward_source: "library",
                    big_reward_reward_id: prize.id,
                    big_reward_title: prize.title,
                    big_reward_description: prize.description ?? "",
                    big_reward_discount_type: prize.discount_type,
                    big_reward_discount_value: prize.discount_value?.toString() ?? "",
                  });
                }}
                className={SELECT}
              >
                <option value="">No saved prize</option>
                {savedPrizes.map((prize) => (
                  <option key={prize.id} value={prize.id}>
                    {prize.title}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        <Field label="More about the big prize" error={errors.big_reward_description}>
          {(props) => (
            <Textarea
              {...props}
              rows={2}
              maxLength={300}
              value={form.big_reward_description}
              onChange={(e) => setPrize({ big_reward_description: e.target.value })}
              className={INPUT}
            />
          )}
        </Field>
        {form.big_reward_source === "custom" && (
          <label className="flex min-h-12 cursor-pointer items-center gap-3 text-base text-white">
            <input
              type="checkbox"
              checked={form.big_reward_save_to_library}
              onChange={(e) => set({ big_reward_save_to_library: e.target.checked })}
              className="size-6 shrink-0 accent-red-600"
            />
            Also keep this big prize in Saved prizes
          </label>
        )}
      </MoreOptions>

      <div className="space-y-3">
        <FieldError>{bottomError(errors, QUEST_SHOWN)}</FieldError>
        <PrimaryButton type="submit" pending={saving} pendingLabel="Saving…">
          {saveLabel}
        </PrimaryButton>
        <SecondaryButton onClick={onCancel} disabled={saving}>
          Cancel
        </SecondaryButton>
      </div>
    </form>
  );
}
