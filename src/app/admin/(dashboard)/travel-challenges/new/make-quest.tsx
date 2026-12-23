"use client";

// Make a quest, one question per screen: small prize, big prize, 6 places, how
// long, check. Everything a traveler never sees (radius, XP, proof type) gets
// its default in createQuestWithWizard; the full editor stays available for
// fine-tuning.

import { useRef, useState } from "react";
import {
  BigChoice,
  DoneScreen,
  Field,
  MoreOptions,
  maybeSaved,
  Notice,
  PleaseWait,
  PrimaryLink,
  SecondaryButton,
  SecondaryLink,
  StepScreen,
  tryAction,
  useDraft,
  useSteps,
} from "@/components/dashboard/merchant-ui";
import { Input } from "@/components/ui/input";
import { QuestAppPreview } from "@/components/quest-app-card";
import { createQuestWithWizard, type WizardField } from "@/lib/actions/questWizard";
import { manilaToday } from "@/lib/quest-window";
import { TRAVEL_CHALLENGE_STOP_COUNT } from "@/lib/validations/marketplace";
import { PlacesStep, useNearbyPlaces } from "./places-step";
import { QuestPhoto } from "./quest-photo";
import { chosenPhoto, type Answers, type Prize } from "./answers";

type Shop = { id: string; name: string; city: string | null };
type Step = "intro" | "shop" | "small" | "big" | "places" | "time" | "check";

const NEED = TRAVEL_CHALLENGE_STOP_COUNT;
const SMALL_PRIZES = ["Free drink", "Free dessert", "Free snack", "10% off"];
const BIG_PRIZES = ["Free meal", "Free souvenir", "Free night's stay", "50% off"];
const DURATIONS = [
  { days: 14, label: "2 weeks" },
  { days: 30, label: "1 month", help: "Most shops choose this." },
  { days: 90, label: "3 months" },
] as const;

const NO_PRIZE: Prize = { choice: "", typed: "" };
const EMPTY: Answers = {
  shopId: "",
  small: NO_PRIZE,
  big: NO_PRIZE,
  places: [],
  days: 30,
  name: null,
  photo: "auto",
  uploadedUrl: "",
  questId: "",
};

/** The question that owns each answer the server can refuse. */
const FIELD_STEP: Partial<Record<WizardField, Step>> = {
  businessId: "shop",
  stopReward: "small",
  bigReward: "big",
  placeIds: "places",
  durationDays: "time",
};

function prizeText(prize: Prize) {
  return (prize.choice === "other" ? prize.typed : prize.choice).trim();
}

function prizeProblem(prize: Prize) {
  if (!prize.choice) return "Please choose a prize.";
  if (prizeText(prize).length < 3) return "Please type the prize. Use at least 3 letters.";
  return null;
}

function longDate(day: string) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-PH", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Last day of a quest that starts today. Matches createQuestWithWizard. */
function lastDay(days: number) {
  return manilaToday(new Date(Date.now() + days * 86_400_000));
}

export function MakeQuest({ shops }: { shops: Shop[] }) {
  const { draft, update, clear, ready } = useDraft<Answers>("new-quest", EMPTY);
  // Kept apart from the answers, which are cleared once the quest is saved.
  const saved = useDraft("new-quest-saved", { id: "", endsOn: "", problem: "", firstAnswers: false });
  const [problem, setProblem] = useState<{ step: Step; text: string } | null>(null);
  const [nameProblem, setNameProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  // Answers kept for a shop that is not in this list (another merchant, while
  // acting as one) are not used.
  function mine(kept: Answers): Answers {
    if (shops.some((s) => s.id === kept.shopId)) return kept;
    return { ...EMPTY, shopId: shops.length === 1 ? shops[0].id : "" };
  }
  const answers = mine(draft);
  const shop = shops.find((s) => s.id === answers.shopId);
  const nearby = useNearbyPlaces(ready ? answers.shopId : "");

  function save(patch: Partial<Answers>) {
    setProblem(null);
    update((kept) => ({ ...mine(kept), ...patch }));
  }

  const order: Step[] =
    shops.length > 1
      ? ["intro", "shop", "small", "big", "places", "time", "check"]
      : ["intro", "small", "big", "places", "time", "check"];

  const steps = useSteps<Step>(order, {
    isAnswered: (step) => {
      if (step === "shop") return !!shop;
      if (step === "small") return !prizeProblem(answers.small);
      if (step === "big") return !prizeProblem(answers.big);
      if (step === "places") return answers.places.length === NEED;
      return true;
    },
  });

  if (!ready || !saved.ready) return <PleaseWait />;

  if (steps.finished && saved.draft.id) {
    const { id, endsOn, problem: unfinished, firstAnswers } = saved.draft;
    const questHref = `/admin/travel-challenges/${id}`;
    if (unfinished) {
      return (
        <StepScreen question="Your quest is saved but not finished." help="Travelers cannot see it yet.">
          <Notice tone="warning">{unfinished}</Notice>
          <PrimaryLink href={questHref}>Finish my quest</PrimaryLink>
          <SecondaryLink href="/admin">Go to Home</SecondaryLink>
        </StepScreen>
      );
    }
    if (firstAnswers) {
      return (
        <DoneScreen
          title="This quest was saved with your first answers."
          message={
            <p>
              Your first try worked{endsOn && `, and the quest is on until ${longDate(endsOn)}`}. The
              answers you changed after that were not saved. To change them, tap See my quest.
            </p>
          }
        >
          <PrimaryLink href={questHref}>See my quest</PrimaryLink>
          <SecondaryLink href="/admin">Go to Home</SecondaryLink>
        </DoneScreen>
      );
    }
    return (
      <DoneScreen
        title={endsOn ? `Your quest is on until ${longDate(endsOn)}.` : "Your quest is on."}
        next={[
          "Travelers visit and send photos.",
          "You check the photos in Check visits.",
          "They come to your shop for the prize.",
        ]}
      >
        <PrimaryLink href="/admin">Go to Home</PrimaryLink>
        <SecondaryLink href={questHref}>See my quest</SecondaryLink>
      </DoneScreen>
    );
  }

  // The intro is not a question, so it is left out of "Step 2 of 5".
  const screen = {
    ...steps.screen,
    number: steps.screen.number - 1,
    total: steps.screen.total - 1,
    error: problem?.step === steps.step ? problem.text : undefined,
  };

  function next(missing: string | null) {
    if (missing) {
      setProblem({ step: steps.step, text: missing });
      return;
    }
    setProblem(null);
    steps.next();
  }

  function showNameProblem(text: string) {
    setNameProblem(text);
    // The name is inside the closed "More options".
    nameRef.current?.closest("details")?.setAttribute("open", "");
    nameRef.current?.focus();
  }

  const name = answers.name ?? `${shop?.name ?? "Our"} Adventure`.slice(0, 120).trim();
  const smallPrize = prizeText(answers.small);
  const bigPrize = prizeText(answers.big);
  const photo = chosenPhoto(answers);

  async function start() {
    setProblem(null);
    setNameProblem(null);
    if (uploading) {
      setProblem({ step: "check", text: "Your photo is still being sent. Please wait a moment." });
      return;
    }
    if (name.trim().length < 3) {
      showNameProblem("Please type a quest name. Use at least 3 letters.");
      return;
    }

    setSending(true);
    // Kept before sending, so it is known even if the page is reloaded while
    // the server is still working. Missing only on a page opened without https.
    const questId = answers.questId || crypto.randomUUID?.() || "";
    save({ questId });
    const result = await tryAction(() =>
      createQuestWithWizard({
        id: questId || undefined,
        businessId: answers.shopId,
        title: name,
        stopReward: { title: smallPrize },
        bigReward: { title: bigPrize },
        placeIds: answers.places.map((p) => p.id),
        coverUrl: photo ?? undefined,
        durationDays: answers.days,
      })
    );
    setSending(false);

    if ("success" in result) {
      saved.update({ id: result.id, endsOn: result.endsOn, problem: "", firstAnswers: !!result.firstAnswers });
      steps.finish();
      clear();
      return;
    }
    if ("id" in result && result.id) {
      saved.update({ id: result.id, endsOn: "", problem: result.error, firstAnswers: false });
      steps.finish();
      clear();
      return;
    }
    if (maybeSaved(result.error)) {
      setProblem({ step: "check", text: result.error });
      return;
    }

    const field = "field" in result ? result.field : undefined;
    if (field === "title") {
      showNameProblem(result.error);
      return;
    }
    if ("badPlaceIds" in result && result.badPlaceIds) {
      const bad = result.badPlaceIds;
      save({ places: answers.places.filter((p) => !bad.includes(p.id)) });
      nearby.reload();
    }
    const owner = field && FIELD_STEP[field];
    const target = owner && order.includes(owner) ? owner : "check";
    setProblem({ step: target, text: result.error });
    if (target !== "check") steps.change(target);
  }

  switch (steps.step) {
    case "intro":
      return (
        <StepScreen
          question="What is a quest?"
          help={`Travelers use the TravelTomo app to visit ${NEED} places near you. They take a photo at each place. Then they come to your shop for their prizes.`}
          nextLabel="Start"
          onNext={() => next(null)}
          backHref="/admin/travel-challenges"
        />
      );

    case "shop":
      return (
        <StepScreen
          {...screen}
          question="Which shop is this for?"
          onNext={() => next(shop ? null : "Please choose your shop.")}
        >
          {shops.map((s) => (
            <BigChoice
              key={s.id}
              selected={s.id === answers.shopId}
              help={s.city}
              onSelect={() => {
                // The places are near the shop, so a new shop needs new ones.
                if (s.id !== answers.shopId) save({ shopId: s.id, places: [], photo: "auto" });
              }}
            >
              {s.name}
            </BigChoice>
          ))}
        </StepScreen>
      );

    case "small":
      return (
        <PrizeStep
          key="small"
          screen={screen}
          question="What small prize do they get for each place?"
          help={`You give this at your shop. One traveler can get it up to ${NEED} times.`}
          ideas={SMALL_PRIZES}
          prize={answers.small}
          onChange={(small) => save({ small })}
          onNext={next}
        />
      );

    case "big":
      return (
        <PrizeStep
          key="big"
          screen={screen}
          question={`What is the big prize for visiting all ${NEED}?`}
          help="You give this at your shop."
          ideas={BIG_PRIZES}
          prize={answers.big}
          onChange={(big) => save({ big })}
          onNext={next}
        />
      );

    case "places":
      return (
        <PlacesStep
          screen={screen}
          shopId={answers.shopId}
          nearby={nearby}
          picked={answers.places}
          onChange={(places) => save({ places })}
          onNext={next}
        />
      );

    case "time":
      return (
        <StepScreen {...screen} question="How long will it run?" onNext={() => next(null)}>
          {DURATIONS.map((d) => (
            <BigChoice
              key={d.days}
              selected={d.days === answers.days}
              onSelect={() => save({ days: d.days })}
              help={`${"help" in d ? `${d.help} ` : ""}Last day: ${longDate(lastDay(d.days))}`}
            >
              {d.label}
            </BigChoice>
          ))}
        </StepScreen>
      );

    case "check":
      return (
        <StepScreen
          {...screen}
          question="Is this correct?"
          nextLabel="Start my quest"
          onNext={start}
          pending={sending}
          pendingLabel="Starting your quest. Please wait…"
        >
          <dl className="divide-y divide-zinc-700 rounded-xl border border-zinc-600 bg-zinc-900 px-4">
            {shops.length > 1 && (
              <Answer label="Shop" disabled={sending} onChange={() => steps.change("shop")}>
                {shop?.name}
              </Answer>
            )}
            <Answer label="Small prize for each place" disabled={sending} onChange={() => steps.change("small")}>
              {smallPrize}
            </Answer>
            <Answer label={`Big prize for all ${NEED}`} disabled={sending} onChange={() => steps.change("big")}>
              {bigPrize}
            </Answer>
            <Answer label={`${NEED} places`} disabled={sending} onChange={() => steps.change("places")}>
              <ol className="list-inside list-decimal space-y-1">
                {answers.places.map((p) => (
                  <li key={p.id}>{p.name}</li>
                ))}
              </ol>
            </Answer>
            <Answer label="Last day" disabled={sending} onChange={() => steps.change("time")}>
              {longDate(lastDay(answers.days))}
            </Answer>
          </dl>

          <MoreOptions>
            <Field label="Quest name" help="Travelers see this name in the app." error={nameProblem}>
              {(props) => (
                <Input
                  {...props}
                  ref={nameRef}
                  value={name}
                  maxLength={120}
                  disabled={sending}
                  onChange={(e) => {
                    setNameProblem(null);
                    save({ name: e.target.value });
                  }}
                  onKeyDown={(e) => {
                    // Enter in the name must not start the quest.
                    if (e.key === "Enter") e.preventDefault();
                  }}
                />
              )}
            </Field>
            <QuestPhoto
              answers={answers}
              disabled={sending}
              uploading={uploading}
              onUploading={setUploading}
              onChange={save}
            />
            <QuestAppPreview
              title={name}
              bigReward={bigPrize}
              businessName={shop?.name}
              city={shop?.city}
              coverUrl={photo}
            />
          </MoreOptions>

          <p className="text-base text-zinc-100">
            Travelers can play it right away. They come to {shop?.name} for their prizes.
          </p>
        </StepScreen>
      );
  }
}

/** One line of the check screen, with its own "Change" button. */
function Answer({
  label,
  disabled,
  onChange,
  children,
}: {
  label: string;
  disabled: boolean;
  onChange: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 py-4">
      <div className="min-w-0 flex-1">
        <dt className="text-base text-zinc-300">{label}</dt>
        <dd className="text-lg font-semibold break-words text-white">{children}</dd>
      </div>
      <dd className="shrink-0">
        <SecondaryButton
          onClick={onChange}
          disabled={disabled}
          aria-label={`Change: ${label}`}
          className="min-h-12 w-auto px-4 py-2 text-base"
        >
          Change
        </SecondaryButton>
      </dd>
    </div>
  );
}

function PrizeStep({
  screen,
  question,
  help,
  ideas,
  prize,
  onChange,
  onNext,
}: {
  screen: { number: number; total: number; onBack?: () => void; error?: string };
  question: string;
  help: string;
  ideas: string[];
  prize: Prize;
  onChange: (prize: Prize) => void;
  onNext: (missing: string | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const typing = prize.choice === "other";
  return (
    <StepScreen
      {...screen}
      // With the text box open, the error belongs beside it.
      error={typing ? undefined : screen.error}
      question={question}
      help={help}
      onNext={() => {
        const missing = prizeProblem(prize);
        onNext(missing);
        if (missing) inputRef.current?.focus();
      }}
    >
      {ideas.map((idea) => (
        <BigChoice
          key={idea}
          selected={prize.choice === idea}
          onSelect={() => onChange({ ...prize, choice: idea })}
        >
          {idea}
        </BigChoice>
      ))}
      <BigChoice selected={typing} onSelect={() => onChange({ ...prize, choice: "other" })}>
        Something else
      </BigChoice>
      {typing && (
        <Field label="Type the prize" help="Example: Free halo-halo" error={screen.error}>
          {(props) => (
            <Input
              {...props}
              ref={inputRef}
              autoFocus
              value={prize.typed}
              maxLength={100}
              autoComplete="off"
              onChange={(e) => onChange({ ...prize, typed: e.target.value })}
            />
          )}
        </Field>
      )}
    </StepScreen>
  );
}
