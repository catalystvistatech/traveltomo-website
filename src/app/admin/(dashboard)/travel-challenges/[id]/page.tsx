"use client";

import { useEffect, useRef, useState, use as unwrap } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Loader2, MapPin, Pencil, Search, Trash2 } from "lucide-react";
import { APIProvider, Map, Marker, useMap } from "@vis.gl/react-google-maps";
import {
  getTravelChallenge,
  addChildChallenge,
  removeChildChallenge,
  updateChildChallenge,
  updateTravelChallenge,
  setTravelChallengeBusiness,
  renewTravelChallenge,
  deleteTravelChallenge,
  submitTravelChallengeForReview,
  cloneTemplateIntoTravelChallenge,
  listMerchantBusinesses,
  listMerchantLibraryRewards,
} from "@/lib/actions/travelChallenges";
import { listPublishedTemplates } from "@/lib/actions/templates";
import { establishmentTypeFromCategory } from "@/lib/establishment";
import type { PlacePrediction } from "@/components/business-location-picker";
import { PageSkeleton } from "@/components/dashboard/page-skeleton";
import {
  Field,
  FieldError,
  MoreOptions,
  NO_CONNECTION,
  maybeSaved,
  Notice,
  PrimaryButton,
  PrimaryLink,
  SecondaryButton,
  SecondaryLink,
  tryAction,
} from "@/components/dashboard/merchant-ui";
import { QuestAppPreview } from "@/components/quest-app-card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { manilaToday } from "@/lib/quest-window";
import {
  ESTABLISHMENT_LABELS,
  ESTABLISHMENT_TYPES,
  TRAVEL_CHALLENGE_STOP_COUNT,
} from "@/lib/validations/marketplace";
import {
  bottomError,
  describeQuest,
  FormHeading,
  inThirtyDays,
  INPUT,
  isWholeNumber,
  LONG_TOAST,
  longDate,
  plural,
  PrizeKind,
  QuestForm,
  questValues,
  readErrors,
  SELECT,
  StatusPill,
  useAsk,
  useFocusFirstError,
  type FormErrors,
  type PrizeType,
  type Rec,
  type SavedPrize,
} from "../quest-card";
import { wordsForNewPlace } from "./place-words";

const LIST = "/admin/travel-challenges";
const MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? "";

type LatLng = { lat: number; lng: number };
const ANGELES_CITY: LatLng = { lat: 15.1449, lng: 120.5887 };

function loadQuest(id: string) {
  return tryAction(async () => ({ quest: (await getTravelChallenge(id)) as Rec | null }));
}

/** Travelers can see a place only in these statuses (see challenge-progress.ts). */
function isVisible(place: Rec) {
  return place.status === "live" || place.status === "approved";
}

function firstPrize(place: Rec): Rec | null {
  return ((place.rewards as Rec[] | null) ?? [])[0] ?? null;
}

export default function TravelChallengeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = unwrap(params);
  const router = useRouter();
  const [loaded, setLoaded] = useState<{ quest: Rec | null } | { error: string } | null>(null);
  const [shops, setShops] = useState<Awaited<ReturnType<typeof listMerchantBusinesses>>>([]);
  const [savedPrizes, setSavedPrizes] = useState<SavedPrize[]>([]);
  const [ideas, setIdeas] = useState<Rec[]>([]);
  // A form replaces the page while it is open, so it is always where the owner looks.
  const [form, setForm] = useState<"quest" | { place: Rec | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [shopError, setShopError] = useState<string>();
  const { ask, dialog } = useAsk();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const leftForm = useRef(false);
  // One id for each idea being added, so trying again cannot add it twice.
  const ideaIds = useRef<Record<string, string | undefined>>({});

  useEffect(() => {
    let open = true;
    loadQuest(id).then((r) => {
      if (open) setLoaded(r);
    });
    // The page works without these, so a failed load only hides the extra choices.
    const ignore = () => {};
    listPublishedTemplates().then((r) => open && setIdeas(r as Rec[]), ignore);
    listMerchantBusinesses().then((r) => open && setShops(r), ignore);
    listMerchantLibraryRewards().then((r) => open && setSavedPrizes(r), ignore);
    return () => {
      open = false;
    };
  }, [id]);

  // Back at the page after a form: start at the top, where the next step is.
  useEffect(() => {
    if (form || !leftForm.current) return;
    leftForm.current = false;
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [form]);

  function openForm(next: "quest" | { place: Rec | null }) {
    setError(undefined);
    setForm(next);
  }

  function closeForm() {
    leftForm.current = true;
    setForm(null);
  }

  /**
   * Loads the quest again without hiding the page. If that fails, the page says
   * so: a form filled with old answers would undo what was just saved.
   */
  async function reload() {
    const r = await loadQuest(id);
    // The list on the page is right again, so the next idea is a new place.
    if (!("error" in r)) ideaIds.current = {};
    setLoaded(r);
  }

  if (!loaded) return <PageSkeleton variant="list" />;

  if ("error" in loaded || !loaded.quest) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Notice tone="error">
          {"error" in loaded ? loaded.error : "We could not open this quest. Please try again."}
        </Notice>
        <PrimaryButton
          onClick={() => {
            setLoaded(null);
            loadQuest(id).then(setLoaded);
          }}
        >
          Try again
        </PrimaryButton>
        <SecondaryLink href={LIST}>Back to Quests</SecondaryLink>
      </div>
    );
  }

  const quest = loaded.quest;
  const title = (quest.title as string | null) ?? "";
  const places = (quest.challenges as Rec[] | null) ?? [];
  const isOn = quest.status === "live" || quest.status === "approved";
  const visible = places.filter(isVisible).length;
  const { label, color, line, next, missing } = describeQuest(quest, {
    places: places.length,
    hidden: places.length - visible,
  });
  const cap = quest.max_total_completions as number | null;
  const bigPrize = (quest.big_reward_title as string | null)?.trim();
  // An old quest may have no shop. With only one shop, it can only be that one.
  const shop = (quest.business ?? (shops.length === 1 ? shops[0] : null)) as Rec | null;
  const shopName = (shop?.name as string | null) ?? "";
  const shopId = (quest.business_id as string | null) ?? "";
  const shopPin = pinOf(shop);

  if (form === "quest") {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <FormHeading>Change quest details</FormHeading>
        <QuestForm
          initial={questValues(quest)}
          savedPrizes={savedPrizes}
          saveLabel="Save"
          onCancel={closeForm}
          onSave={async (payload) => {
            const r = await updateTravelChallenge(id, payload);
            if ("error" in r) return { error: r.error };
            await reload();
            closeForm();
            toast.success("Saved.", LONG_TOAST);
            // A new prize may have been kept.
            listMerchantLibraryRewards().then(setSavedPrizes, () => {});
            return { success: true };
          }}
        />
      </div>
    );
  }

  if (form) {
    return (
      <PlaceForm
        questId={id}
        place={form.place}
        shopName={shopName}
        shopPin={shopPin}
        onCancel={(lostReply) => {
          closeForm();
          if (lostReply) reload();
        }}
        onSaved={async () => {
          await reload();
          closeForm();
          toast.success(form.place ? "Saved." : "Place added.", LONG_TOAST);
        }}
      />
    );
  }

  async function publish(done: string) {
    setBusy(true);
    setError(undefined);
    const r = await tryAction(() => submitTravelChallengeForReview(id));
    if ("error" in r) setError(r.error);
    else {
      toast.success(done, LONG_TOAST);
      await reload();
    }
    setBusy(false);
  }

  function askToRemove(place: Rec) {
    ask({
      title: "Remove this place?",
      description: `"${place.title as string}" will be gone from this quest. You cannot get it back.`,
      confirmLabel: "Yes, remove it",
      run: async () => {
        const r = await removeChildChallenge(place.id as string);
        if ("error" in r) return r.error;
        await reload();
        toast.success("Place removed.", LONG_TOAST);
      },
    });
  }

  function askToTrash() {
    ask({
      title: "Move this quest to the Trash?",
      description: `Travelers will not see "${title}" anymore. You can put it back within 30 days, from the Quests page.`,
      confirmLabel: "Yes, move to Trash",
      run: async () => {
        const r = await deleteTravelChallenge(id);
        if ("error" in r) return r.error;
        toast.success("The quest is in the Trash.", LONG_TOAST);
        router.push(LIST);
      },
    });
  }

  function askToAddIdea(idea: Rec) {
    const prize = `${idea.title as string} reward`;
    ask({
      title: "Add this idea to your quest?",
      description: `It will be at ${shopName || "your shop"}. The prize will be "${prize}", 10% off. You can change it after.${
        isOn ? " Travelers will see it right away." : ""
      }`,
      confirmLabel: "Yes, add it",
      run: async () => {
        if (!shop) return "Please choose which shop this quest is for first. It is in More options.";
        if (!shopPin) return "Please show us where your shop is first. Open My shop in the menu.";
        const ideaId = idea.id as string;
        const newId = (ideaIds.current[ideaId] ??= crypto.randomUUID?.());
        const r = await cloneTemplateIntoTravelChallenge(
          id,
          ideaId,
          {
            latitude: shopPin.lat,
            longitude: shopPin.lng,
            reward_title: prize,
            reward_discount_type: "percentage",
            reward_discount_value: 10,
          },
          newId
        );
        if ("error" in r) return Object.values(readErrors(r.error))[0];
        await reload();
        toast.success("Place added. Tap Change to edit it.", LONG_TOAST);
      },
    });
  }

  async function changeShop(value: string) {
    setBusy(true);
    setShopError(undefined);
    const r = await tryAction(() => setTravelChallengeBusiness(id, value || null));
    if ("error" in r) setShopError(r.error);
    else {
      await reload();
      toast.success("Shop changed.", LONG_TOAST);
    }
    setBusy(false);
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link
        href={LIST}
        className="inline-flex min-h-12 items-center gap-2 text-base text-zinc-200 underline underline-offset-4 hover:text-white"
      >
        <ArrowLeft className="size-5" aria-hidden /> Back to Quests
      </Link>

      <header className="space-y-3">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl leading-tight font-bold break-words text-white outline-none sm:text-3xl"
        >
          {title}
        </h1>
        <StatusPill label={label} color={color} />
        <p className="text-lg text-zinc-100">{line}</p>
        {cap != null && (
          <p className="text-base text-zinc-300">
            {(quest.current_total_completions as number | null) ?? 0} of {plural(cap, "winner")} so far.
          </p>
        )}
      </header>

      <div className="space-y-3">
        {next === "places" && (
          <PrimaryButton onClick={() => openForm({ place: null })}>Add a place</PrimaryButton>
        )}
        {next === "dates" && (
          <PrimaryButton onClick={() => openForm("quest")}>Choose the last day</PrimaryButton>
        )}
        {next === "start" && (
          <PrimaryButton pending={busy} onClick={() => publish("Your quest is on.")}>
            Start my quest
          </PrimaryButton>
        )}
        {next === "show" && (
          <PrimaryButton pending={busy} onClick={() => publish("Travelers can now see every place.")}>
            Show every place to travelers
          </PrimaryButton>
        )}
        {next === "winners" && (
          <>
            <p className="text-base text-zinc-300">
              To run it again, open More options in the next page and raise the number of winners.
            </p>
            <PrimaryButton onClick={() => openForm("quest")}>Allow more winners</PrimaryButton>
          </>
        )}
        {next === "again" && <RunAgain id={id} onRenewed={reload} />}
        {next === "visits" && <PrimaryLink href="/admin/completions">Check visits</PrimaryLink>}
        <FieldError>{error}</FieldError>
      </div>

      {!quest.cover_url && (
        <Notice tone="warning" title="This quest has no photo.">
          <p>More travelers open a quest that has a photo.</p>
          <SecondaryButton className="mt-3" onClick={() => openForm("quest")}>
            Add a photo
          </SecondaryButton>
        </Notice>
      )}

      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-white">
            Places ({places.length} of {TRAVEL_CHALLENGE_STOP_COUNT})
          </h2>
          <p className="text-base text-zinc-300">
            {isOn && missing === 0
              ? `This quest is on, so it must keep ${TRAVEL_CHALLENGE_STOP_COUNT} places. To use another place, tap Change.`
              : "Travelers get a small prize for each place."}
          </p>
          {bigPrize && <p className="text-base text-zinc-300">Big prize for visiting all: {bigPrize}</p>}
        </div>
        {places.length > 0 && (
          <ol className="space-y-3">
            {places.map((place, i) => {
              const prize = firstPrize(place)?.title as string | undefined;
              // The server refuses to take a place away from a quest that is on.
              const canRemove = !isOn || !isVisible(place) || visible > TRAVEL_CHALLENGE_STOP_COUNT;
              return (
                <li key={place.id as string} className="space-y-3 rounded-xl border border-zinc-700 bg-zinc-900 p-4">
                  <div className="space-y-1 text-base break-words text-zinc-300">
                    <h3 className="text-lg font-semibold text-white">
                      {i + 1}. {place.title as string}
                    </h3>
                    <p>{describeProof(place)}</p>
                    <p>{prize ? `Prize: ${prize}` : "No prize yet"}</p>
                    {isOn && !isVisible(place) && (
                      <p className="font-medium text-amber-200">Travelers cannot see this place yet.</p>
                    )}
                  </div>
                  <div className={canRemove ? "grid gap-3 sm:grid-cols-2" : undefined}>
                    <SecondaryButton
                      aria-label={`Change: ${place.title as string}`}
                      onClick={() => openForm({ place })}
                    >
                      <Pencil className="size-5" aria-hidden /> Change
                    </SecondaryButton>
                    {canRemove && (
                      <SecondaryButton
                        aria-label={`Remove: ${place.title as string}`}
                        onClick={() => askToRemove(place)}
                      >
                        <Trash2 className="size-5" aria-hidden /> Remove
                      </SecondaryButton>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {missing > 0 && next !== "places" && (
          <SecondaryButton onClick={() => openForm({ place: null })}>Add a place</SecondaryButton>
        )}
      </section>

      <QuestAppPreview
        title={title}
        bigReward={bigPrize ?? null}
        businessName={shopName || null}
        city={(shop?.city as string | null) ?? null}
        coverUrl={(quest.cover_url as string | null) ?? null}
      />

      <MoreOptions>
        <SecondaryButton onClick={() => openForm("quest")}>
          <Pencil className="size-5" aria-hidden /> Change name, photo, dates or big prize
        </SecondaryButton>

        {shops.length > 1 && (
          <Field
            label="Which shop is this for?"
            help="Travelers get every prize at this shop."
            error={shopError}
          >
            {(props) => (
              <select
                {...props}
                value={shopId}
                disabled={busy}
                onChange={(e) => changeShop(e.target.value)}
                className={SELECT}
              >
                <option value="">No shop</option>
                {shops
                  // The current shop stays in the list while it is being checked again.
                  .filter((s) => s.verification_status === "approved" || s.id === shopId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            )}
          </Field>
        )}

        {ideas.length > 0 && (
          <MoreOptions title="Ideas for a place">
            {missing === 0 ? (
              <p className="text-base text-zinc-300">
                Your quest already has {TRAVEL_CHALLENGE_STOP_COUNT} places, so you cannot add an idea.
              </p>
            ) : (
              <ul className="space-y-3">
                {ideas.map((idea) => (
                  <li key={idea.id as string} className="space-y-3 rounded-xl border border-zinc-700 bg-zinc-900 p-4">
                    <div className="text-base break-words">
                      <p className="font-semibold text-white">{idea.title as string}</p>
                      <p className="text-zinc-300">{idea.description as string}</p>
                    </div>
                    <SecondaryButton
                      aria-label={`Add this idea: ${idea.title as string}`}
                      onClick={() => askToAddIdea(idea)}
                    >
                      Add this idea
                    </SecondaryButton>
                  </li>
                ))}
              </ul>
            )}
          </MoreOptions>
        )}

        <SecondaryButton onClick={askToTrash}>
          <Trash2 className="size-5" aria-hidden /> Move this quest to the Trash
        </SecondaryButton>
      </MoreOptions>

      {dialog}
    </div>
  );
}

function pinOf(rec: Rec | null): LatLng | null {
  if (rec?.latitude == null || rec.longitude == null) return null;
  return { lat: Number(rec.latitude), lng: Number(rec.longitude) };
}

function describeProof(place: Rec): string {
  switch (place.verification_type) {
    case "photo_upload":
      return "Travelers take a photo here.";
    case "gps":
      return place.duration_minutes == null
        ? "Travelers stay here for a while."
        : `Travelers stay here for ${plural(place.duration_minutes as number, "minute")}.`;
    case "qr_scan":
      return "Travelers scan a code here.";
    case "quiz_answer":
      return "Travelers answer a question here.";
    default:
      return "Travelers visit this place.";
  }
}

/** Starts an ended quest again until the chosen day (30 days from today at first). */
function RunAgain({ id, onRenewed }: { id: string; onRenewed: () => Promise<void> }) {
  const [endDate, setEndDate] = useState(inThirtyDays);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function run(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!endDate || endDate < manilaToday()) {
      setError("Choose today or a later day.");
      return;
    }
    setBusy(true);
    setError(undefined);
    const r = await tryAction(() => renewTravelChallenge(id, endDate));
    if ("error" in r) setError(r.error);
    else {
      toast.success(`Your quest is on until ${longDate(endDate)}.`, LONG_TOAST);
      await onRenewed();
    }
    setBusy(false);
  }

  return (
    <form noValidate onSubmit={run} className="space-y-4">
      <Field
        label="New last day"
        help={endDate ? `Travelers can play until ${longDate(endDate)}.` : undefined}
        error={error}
      >
        {(props) => (
          <Input
            {...props}
            type="date"
            value={endDate}
            min={manilaToday()}
            onChange={(e) => setEndDate(e.target.value)}
            className={INPUT}
          />
        )}
      </Field>
      <PrimaryButton type="submit" pending={busy}>
        Run it again
      </PrimaryButton>
    </form>
  );
}

// ─── One place ─────────────────────────────────────────────────────────────

/** Saved as a JSON string by the server action, but as a list by older rows. */
function savedChoices(value: unknown): string[] | undefined {
  let list = value;
  if (typeof value === "string") {
    try {
      list = JSON.parse(value);
    } catch {
      return undefined;
    }
  }
  if (!Array.isArray(list)) return undefined;
  const choices = list.map(String).filter(Boolean);
  return choices.length > 0 ? choices : undefined;
}

/**
 * A place as form values; `null` gives a new one. Saving overwrites the whole
 * place and its prize, so every value the action writes must be here, also the
 * ones this form does not show.
 */
function placeValues(place: Rec | null) {
  const rec = place ?? {};
  const prize = firstPrize(rec);
  const text = (value: unknown) => (value == null ? "" : String(value));
  return {
    title: text(rec.title),
    description: text(rec.description),
    instructions: text(rec.instructions),
    type: (rec.type as string | null) ?? "checkin",
    verification_type: (rec.verification_type as string | null) ?? (place ? "gps" : "photo_upload"),
    establishment_type: text(rec.establishment_type),
    xp_reward: (rec.xp_reward as number | null) ?? 50,
    radius_meters: (rec.radius_meters as number | null) ?? 50,
    duration_minutes: text(rec.duration_minutes),
    latitude: text(rec.latitude),
    longitude: text(rec.longitude),
    // The database adds seconds ("09:00:00"), which the server does not accept back.
    time_of_day_start: text(rec.time_of_day_start).slice(0, 5),
    time_of_day_end: text(rec.time_of_day_end).slice(0, 5),
    days_of_week: Array.isArray(rec.days_of_week) ? (rec.days_of_week as number[]) : [1, 2, 3, 4, 5, 6, 7],
    max_completions: (rec.max_completions as number | null) ?? undefined,
    quiz_question: text(rec.quiz_question),
    quiz_choices: savedChoices(rec.quiz_choices),
    quiz_answer: text(rec.quiz_answer),
    reward_title: text(prize?.title),
    reward_description: text(prize?.description),
    reward_discount_type: ((prize?.discount_type as string | null) ?? "freebie") as PrizeType,
    reward_discount_value: text(prize?.discount_value),
    reward_max_redemptions: (prize?.max_redemptions as number | null) ?? undefined,
    reward_expires_at: text(prize?.expires_at),
  };
}

const PLACE_MORE = ["verification_type", "duration_minutes", "establishment_type", "reward_description"];
const PLACE_SHOWN = [
  "pin",
  "title",
  "description",
  "reward_title",
  "reward_discount_type",
  "reward_discount_value",
  ...PLACE_MORE,
];

function PlaceForm({
  questId,
  place,
  shopName,
  shopPin,
  onSaved,
  onCancel,
}: {
  questId: string;
  /** The place to change, or null to add one. */
  place: Rec | null;
  shopName: string;
  shopPin: LatLng | null;
  onSaved: () => Promise<void>;
  /** `lostReply`: a try lost its connection, so the place may be saved. */
  onCancel: (lostReply: boolean) => void;
}) {
  const [form, setForm] = useState(() => placeValues(place));
  // Stays the same when the owner tries again. Missing only without https.
  const [newId] = useState(() => crypto.randomUUID?.());
  const [lostReply, setLostReply] = useState(false);
  // True once a place was chosen, so the words may be about that place.
  const [chosen, setChosen] = useState(place !== null);
  const { ask, dialog } = useAsk();
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);
  // Moves the map only when we want it to; dragging the pin leaves it alone.
  const [center, setCenter] = useState<LatLng>(() => pinOf(place) ?? shopPin ?? ANGELES_CITY);
  const formRef = useFocusFirstError(errors);

  const set = (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change }));
  const hasPin = form.latitude !== "" && form.longitude !== "";
  const setPin = ({ lat, lng }: LatLng) => {
    set({ latitude: String(lat), longitude: String(lng) });
  };

  function fillFrom(name: string, pin: LatLng, category: string | null = null) {
    const { all, ours, theirs } = wordsForNewPlace(form, name, form.verification_type);
    setPin(pin);
    setCenter(pin);
    setChosen(true);
    set({ ...ours, establishment_type: category ? establishmentTypeFromCategory(category) : "" });
    // Words typed before any place was chosen are about this one.
    if (!chosen || theirs.length === 0) return;
    ask({
      title: "Change the words too?",
      description: (
        <div className="space-y-3">
          <p>You chose {name}. These words may be about the old place:</p>
          <ul className="list-disc space-y-1 pl-6 break-words">
            {theirs.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
          <p>
            New words: {all.title}. {all.description}
          </p>
        </div>
      ),
      confirmLabel: "Yes, use the new words",
      cancelLabel: "No, keep my words",
      run: async () => set(all),
    });
  }

  function changeProof(next: string) {
    const saved = placeValues(place);
    if (place && next === saved.verification_type) {
      // Changed their mind: put back the saved distance and time too.
      set({
        verification_type: next,
        type: saved.type,
        radius_meters: saved.radius_meters,
        duration_minutes: saved.duration_minutes,
      });
    } else if (next === "gps") {
      set({ verification_type: next, type: "checkin", radius_meters: 50, duration_minutes: "30" });
    } else {
      set({ verification_type: next, type: "photo", radius_meters: 100, duration_minutes: "" });
    }
  }

  function check(): FormErrors {
    const problems: FormErrors = {};
    if (!hasPin) problems.pin = "Please show us where this place is. Search for it, or tap the map.";
    if (form.title.trim().length < 3) problems.title = "Type a name with 3 letters or more.";
    if (form.description.trim().length < 10) {
      problems.description = "Please write a little more. Use 10 letters or more.";
    }
    if (form.reward_title.trim().length < 3) problems.reward_title = "Type the prize. Use 3 letters or more.";
    // An older place may have no time set; do not make the owner add one.
    const neverSet = place?.verification_type === "gps" && place.duration_minutes == null;
    if (
      form.verification_type === "gps" &&
      !(neverSet && form.duration_minutes === "") &&
      !isWholeNumber(form.duration_minutes, 1, 480)
    ) {
      problems.duration_minutes = "Type the minutes, from 1 to 480.";
    }
    return problems;
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const problems = check();
    if (Object.keys(problems).length > 0) {
      setErrors(problems);
      return;
    }
    setErrors({});
    setSaving(true);
    const payload = {
      ...form,
      establishment_type: form.establishment_type || undefined,
      latitude: parseFloat(form.latitude),
      longitude: parseFloat(form.longitude),
      duration_minutes: form.duration_minutes ? Number(form.duration_minutes) : undefined,
      reward_discount_value: form.reward_discount_value ? parseFloat(form.reward_discount_value) : undefined,
    };
    const r = await tryAction<{ error: unknown } | { success: boolean }>(() =>
      place ? updateChildChallenge(place.id as string, payload) : addChildChallenge(questId, payload, false, newId)
    );
    if ("error" in r) {
      if (maybeSaved(r.error)) setLostReply(true);
      setErrors(readErrors(r.error));
      setSaving(false);
      return;
    }
    // The button keeps waiting until this form closes.
    await onSaved();
  }

  return (
    <form ref={formRef} noValidate onSubmit={save} className="mx-auto max-w-2xl space-y-6">
      <FormHeading>{place ? "Change this place" : "Add a place"}</FormHeading>

      <PlaceSearch
        near={shopPin}
        error={hasPin ? undefined : errors.pin}
        onPick={(p) => fillFrom(p.name, { lat: p.lat, lng: p.lng }, p.category)}
      />
      {!place && shopPin && (
        <SecondaryButton onClick={() => fillFrom(shopName || "our shop", shopPin)}>
          This place is my shop
        </SecondaryButton>
      )}

      <div role="group" aria-label="Map" className="space-y-3">
        <p className="text-base text-zinc-200">
          {hasPin
            ? "Is the red pin on the right spot? If not, tap the right spot on the map."
            : "Or tap the spot on the map."}
        </p>
        <div className="overflow-hidden rounded-lg border border-zinc-600">
          {MAPS_KEY ? (
            <APIProvider apiKey={MAPS_KEY}>
              <Map
                style={{ width: "100%", height: 300 }}
                defaultCenter={center}
                defaultZoom={hasPin ? 16 : 13}
                gestureHandling="greedy"
                disableDefaultUI={false}
                colorScheme="DARK"
                onClick={(e) => {
                  if (!e.detail.latLng) return;
                  setPin(e.detail.latLng);
                  setCenter(e.detail.latLng);
                }}
              >
                <MapPanController target={center} zoom={hasPin ? 16 : 13} />
                {hasPin && (
                  <Marker
                    position={{ lat: parseFloat(form.latitude), lng: parseFloat(form.longitude) }}
                    draggable
                    onDragEnd={(e) => {
                      if (e.latLng) setPin({ lat: e.latLng.lat(), lng: e.latLng.lng() });
                    }}
                  />
                )}
              </Map>
            </APIProvider>
          ) : (
            <div className="flex h-40 flex-col items-center justify-center gap-2 bg-zinc-800 px-4 text-center text-base text-zinc-300">
              <MapPin className="size-6 text-red-400" aria-hidden />
              <p>The map is not working now. Please search for the place above.</p>
            </div>
          )}
        </div>
      </div>

      <Field
        label="Name of this place"
        help={place ? "If you tapped another place on the map, change the name too." : undefined}
        error={errors.title}
      >
        {(props) => (
          <Input
            {...props}
            value={form.title}
            maxLength={120}
            onChange={(e) => set({ title: e.target.value })}
            className={INPUT}
          />
        )}
      </Field>
      <Field label="What should travelers do here?" error={errors.description}>
        {(props) => (
          <Textarea
            {...props}
            rows={3}
            maxLength={500}
            value={form.description}
            onChange={(e) => set({ description: e.target.value })}
            placeholder="Take a photo in front of the shop"
            className={INPUT}
          />
        )}
      </Field>
      <Field
        label="What small prize do they get?"
        help="You give this at your shop."
        error={errors.reward_title}
      >
        {(props) => (
          <Input
            {...props}
            value={form.reward_title}
            maxLength={100}
            onChange={(e) => set({ reward_title: e.target.value })}
            placeholder="Free drink"
            className={INPUT}
          />
        )}
      </Field>
      <PrizeKind
        kind={form.reward_discount_type}
        value={form.reward_discount_value}
        onChange={({ kind, value }) =>
          set({ reward_discount_type: kind || "freebie", reward_discount_value: value })
        }
        kindError={errors.reward_discount_type}
        valueError={errors.reward_discount_value}
      />

      <MoreOptions reveal={PLACE_MORE.some((name) => errors[name])}>
        <Field label="How do travelers show they were here?" error={errors.verification_type}>
          {(props) => (
            <select
              {...props}
              value={form.verification_type}
              onChange={(e) => changeProof(e.target.value)}
              className={SELECT}
            >
              <option value="photo_upload">They take a photo</option>
              <option value="gps">They stay here for some minutes</option>
              {/* Only on older places; new ones cannot choose these. */}
              {place?.verification_type === "qr_scan" && <option value="qr_scan">They scan a code</option>}
              {place?.verification_type === "quiz_answer" && (
                <option value="quiz_answer">They answer a question</option>
              )}
            </select>
          )}
        </Field>
        {form.verification_type === "gps" && (
          <Field label="How many minutes must they stay?" error={errors.duration_minutes}>
            {(props) => (
              <Input
                {...props}
                type="number"
                min={1}
                max={480}
                inputMode="numeric"
                value={form.duration_minutes}
                onChange={(e) => set({ duration_minutes: e.target.value })}
                className={INPUT}
              />
            )}
          </Field>
        )}
        <Field label="What kind of place is it?" error={errors.establishment_type}>
          {(props) => (
            <select
              {...props}
              value={form.establishment_type}
              onChange={(e) => set({ establishment_type: e.target.value })}
              className={SELECT}
            >
              <option value="">Any</option>
              {ESTABLISHMENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {ESTABLISHMENT_LABELS[type]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="More about the prize" error={errors.reward_description}>
          {(props) => (
            <Input
              {...props}
              value={form.reward_description}
              maxLength={300}
              onChange={(e) => set({ reward_description: e.target.value })}
              placeholder="Show your code to the cashier"
              className={INPUT}
            />
          )}
        </Field>
      </MoreOptions>

      <div className="space-y-3">
        <FieldError>{bottomError(errors, PLACE_SHOWN)}</FieldError>
        <PrimaryButton type="submit" pending={saving} pendingLabel="Saving…">
          {place ? "Save" : "Add this place"}
        </PrimaryButton>
        <SecondaryButton onClick={() => onCancel(lostReply)} disabled={saving}>
          Cancel
        </SecondaryButton>
      </div>
      {dialog}
    </form>
  );
}

/** Search box with the places found under it. */
function PlaceSearch({
  near,
  error,
  onPick,
}: {
  near: LatLng | null;
  error?: string;
  onPick: (place: PlacePrediction) => void;
}) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<PlacePrediction[]>([]);
  const [message, setMessage] = useState<string>();
  const [searching, setSearching] = useState(false);
  const lat = near?.lat;
  const lng = near?.lng;

  useEffect(() => {
    const words = query.trim();
    if (words.length < 2) return;
    // Aborted when the words change, so a slow old answer never replaces a new one.
    const request = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const params = new URLSearchParams({ q: words });
        if (lat != null && lng != null) {
          params.set("lat", String(lat));
          params.set("lng", String(lng));
        }
        const res = await fetch(`/v1/places/autocomplete?${params}`, { signal: request.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const places = ((await res.json()) as { data?: PlacePrediction[] }).data ?? [];
        if (request.signal.aborted) return;
        setFound(places);
        setMessage(places.length === 0 ? "We did not find it. Check the spelling, or tap the map." : undefined);
      } catch {
        if (request.signal.aborted) return;
        setFound([]);
        setMessage(NO_CONNECTION);
      }
      setSearching(false);
    }, 300);
    return () => {
      clearTimeout(timer);
      request.abort();
    };
  }, [query, lat, lng]);

  function change(next: string) {
    setQuery(next);
    setMessage(undefined);
    if (next.trim().length < 2) {
      setFound([]);
      setSearching(false);
    }
  }

  return (
    <div className="space-y-3">
      <Field label="Search for the place" help="Type the name, then tap it in the list." error={error}>
        {(props) => (
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-zinc-400" aria-hidden />
            <Input
              {...props}
              value={query}
              onChange={(e) => change(e.target.value)}
              onKeyDown={(e) => {
                // Enter would save the whole form.
                if (e.key === "Enter") e.preventDefault();
              }}
              autoComplete="off"
              className={`${INPUT} px-11`}
            />
            {searching && (
              <Loader2 className="absolute top-1/2 right-3 size-5 -translate-y-1/2 animate-spin text-zinc-400" aria-hidden />
            )}
          </div>
        )}
      </Field>
      <p role="status" className="text-base text-amber-200 empty:hidden">
        {message}
      </p>
      {found.length > 0 && (
        <ul className="overflow-hidden rounded-lg border border-zinc-600 bg-zinc-900">
          {found.map((p) => (
            <li key={p.placeId} className="border-b border-zinc-700 last:border-b-0">
              <button
                type="button"
                onClick={() => {
                  onPick(p);
                  change("");
                }}
                className="flex min-h-14 w-full items-start gap-3 px-3 py-3 text-left hover:bg-zinc-800"
              >
                <MapPin className="mt-1 size-5 shrink-0 text-red-400" aria-hidden />
                <span className="min-w-0 flex-1 text-base break-words">
                  <span className="block font-semibold text-white">{p.name}</span>
                  {p.address && <span className="block text-zinc-300">{p.address}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Moves the map when its target changes. The map stays uncontrolled, so it does
 * not snap back while the owner drags it.
 */
function MapPanController({ target: { lat, lng }, zoom }: { target: LatLng; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    map?.panTo({ lat, lng });
  }, [map, lat, lng]);
  useEffect(() => {
    map?.setZoom(zoom);
  }, [map, zoom]);
  return null;
}
