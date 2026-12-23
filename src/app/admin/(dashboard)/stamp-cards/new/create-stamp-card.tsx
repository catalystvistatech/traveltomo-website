"use client";

import { useState, useTransition } from "react";
import { Minus, Plus } from "lucide-react";
import {
  BigChoice,
  DoneScreen,
  Field,
  MoreOptions,
  PleaseWait,
  PrimaryLink,
  SecondaryButton,
  SecondaryLink,
  StepScreen,
  tryAction,
  useDraft,
  useSteps,
} from "@/components/dashboard/merchant-ui";
import { StampCardAppPreview } from "@/components/stamp-card-3d";
import { Input } from "@/components/ui/input";
import { createStampCard } from "@/lib/actions/stampCards";
import { manilaToday } from "@/lib/quest-window";

type Shop = { id: string; name: string; city: string | null };
type Step = "shop" | "stamps" | "gift" | "check";

const STAMP_CHOICES = [5, 6, 8, 10];
// Same limits as the stamp_cards CHECK and createStampCard.
const MIN_STAMPS = 2;
const MAX_STAMPS = 20;
const MAX_NAME = 80;
const MAX_GIFT = 100;
const GIFTS = ["Free coffee", "Free drink", "Free dessert", "Free meal"];
const GIFT_DAYS = [14, 30, 60, null];

const START = {
  /** Kept until the card is made, so a try with a lost reply never makes two. */
  cardId: "",
  shopId: "",
  stamps: 6,
  otherNumber: false,
  gift: "",
  otherGift: false,
  giftText: "",
  /** null: use "{shop} Stamp Card". */
  title: null as string | null,
  endsAt: "",
  giftDays: 30 as number | null,
  welcomeStamp: true,
  stampMethod: "staff_pin" as "staff_pin" | "self_scan",
};

type Answers = typeof START;
type Problem = { at: "step" | "gift" | "title" | "endsAt" | "place"; text: string };

function longDate(day: string) {
  return new Date(`${day}T12:00:00+08:00`).toLocaleDateString("en-PH", {
    timeZone: "Asia/Manila",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export function CreateStampCard({ shops }: { shops: Shop[] }) {
  const { draft: kept, update, clear, ready } = useDraft("stamp-card", START);
  const made = useDraft("stamp-card-made", { id: "", selfScan: false });
  const [problem, setProblem] = useState<Problem | null>(null);
  const [saving, start] = useTransition();

  // Answers kept for a shop that is not in this list (another merchant, while
  // acting as one) are not used.
  function mine(answers: Answers): Answers {
    if (shops.some((s) => s.id === answers.shopId)) return answers;
    return { ...START, shopId: shops.length === 1 ? shops[0].id : "" };
  }
  const draft = mine(kept);
  const shop = shops.find((s) => s.id === draft.shopId);
  const gift = (draft.otherGift ? draft.giftText : draft.gift).trim();
  const title = draft.title ?? (shop ? `${shop.name} Stamp Card`.slice(0, MAX_NAME).trim() : "");

  const questions: Step[] = [...(shops.length > 1 ? (["shop"] as const) : []), "stamps", "gift", "check"];
  const steps = useSteps(questions, {
    isAnswered: (step) => (step === "shop" ? !!shop : step === "gift" ? gift.length >= 3 : true),
  });

  if (!ready || !made.ready) return <PleaseWait />;

  function answer(change: Partial<Answers>) {
    setProblem(null);
    update((answers) => ({ ...mine(answers), ...change }));
  }

  function next() {
    setProblem(null);
    steps.next();
  }

  function save() {
    if (!shop) return;
    if (title.trim().length < 3) {
      setProblem({ at: "title", text: "Please type a card name with 3 letters or more." });
      return;
    }
    if (draft.endsAt && draft.endsAt < manilaToday()) {
      setProblem({ at: "endsAt", text: "This day has passed. Please choose today or a later day." });
      return;
    }
    setProblem(null);
    // Missing only on a page opened without https; the server then makes the id.
    const cardId = draft.cardId || crypto.randomUUID?.() || "";
    update((answers) => ({ ...mine(answers), cardId }));
    start(async () => {
      const result = await tryAction(() =>
        createStampCard({
          id: cardId || undefined,
          businessId: shop.id,
          title,
          stampsRequired: draft.stamps,
          rewardTitle: gift,
          endsAt: draft.endsAt || null,
          stampMethod: draft.stampMethod,
          welcomeBonus: draft.welcomeStamp ? 1 : 0,
          rewardValidDays: draft.giftDays,
        })
      );
      if ("error" in result) {
        setProblem({ at: "needsPlace" in result ? "place" : "step", text: result.error });
        return;
      }
      made.update({ id: result.id, selfScan: draft.stampMethod === "self_scan" });
      steps.finish();
      clear();
    });
  }

  if (steps.finished && made.draft.id) {
    const { id, selfScan } = made.draft;
    const poster = (
      <>
        <p>Print the poster. Put it near the cashier.</p>
        <PrimaryLink href={`/admin/stamp-cards/${id}/poster`}>Print the poster</PrimaryLink>
      </>
    );
    const cashier = (
      <>
        <p>
          Open the cashier screen on a phone or tablet. Keep it open. Customers who scan will show there.
        </p>
        <PrimaryLink href="/admin/counter">Open the cashier screen</PrimaryLink>
      </>
    );
    return (
      <DoneScreen
        title="Your stamp card is ready."
        message={selfScan && "Customers need the TravelTomo app."}
        nextTitle={selfScan ? "Do this now:" : "Do these 2 things:"}
        next={selfScan ? [poster] : [poster, cashier]}
      >
        <SecondaryLink href="/admin">Go to Home</SecondaryLink>
      </DoneScreen>
    );
  }

  const problemAt = (at: Problem["at"]) => (problem?.at === at ? problem.text : undefined);

  if (steps.step === "shop") {
    return (
      <StepScreen
        key="shop"
        {...steps.screen}
        backHref="/admin/stamp-cards"
        question="Which shop is this for?"
        error={problemAt("step")}
        onNext={() => (shop ? next() : setProblem({ at: "step", text: "Please choose your shop." }))}
      >
        {shops.map((s) => (
          <BigChoice
            key={s.id}
            selected={s.id === draft.shopId}
            // A name typed for one shop must not end up on another shop's card.
            onSelect={() => answer(s.id === draft.shopId ? {} : { shopId: s.id, title: null })}
            help={s.city}
          >
            {s.name}
          </BigChoice>
        ))}
      </StepScreen>
    );
  }

  if (steps.step === "stamps") {
    return (
      <StepScreen
        key="stamps"
        {...steps.screen}
        backHref="/admin/stamp-cards"
        question="How many stamps fill the card?"
        help="Customers get a stamp when they buy. A full card gets a free gift."
        onNext={next}
      >
        {STAMP_CHOICES.map((n) => (
          <BigChoice
            key={n}
            selected={!draft.otherNumber && draft.stamps === n}
            onSelect={() => answer({ stamps: n, otherNumber: false })}
            help={n === 6 && "Most shops choose this"}
          >
            {n} stamps
          </BigChoice>
        ))}
        <BigChoice selected={draft.otherNumber} onSelect={() => answer({ otherNumber: true })}>
          Another number
        </BigChoice>
        {draft.otherNumber && (
          <div className="space-y-2 rounded-xl border border-zinc-600 p-4">
            <p role="status" className="text-center text-3xl font-bold text-white">
              {draft.stamps} stamps
            </p>
            <div className="grid grid-cols-2 gap-3">
              <SecondaryButton
                disabled={draft.stamps <= MIN_STAMPS}
                focusableWhenDisabled
                onClick={() => answer({ stamps: Math.max(MIN_STAMPS, draft.stamps - 1) })}
                className="px-2 aria-disabled:opacity-50"
              >
                <Minus className="size-5" aria-hidden /> Less
              </SecondaryButton>
              <SecondaryButton
                disabled={draft.stamps >= MAX_STAMPS}
                focusableWhenDisabled
                onClick={() => answer({ stamps: Math.min(MAX_STAMPS, draft.stamps + 1) })}
                className="px-2 aria-disabled:opacity-50"
              >
                <Plus className="size-5" aria-hidden /> More
              </SecondaryButton>
            </div>
            <p className="text-center text-base text-zinc-300">
              You can choose {MIN_STAMPS} to {MAX_STAMPS}.
            </p>
          </div>
        )}
      </StepScreen>
    );
  }

  if (steps.step === "gift") {
    return (
      <StepScreen
        key="gift"
        {...steps.screen}
        question="What free gift do they get?"
        error={problemAt("step")}
        onNext={() => {
          if (gift.length >= 3) next();
          else if (draft.otherGift) setProblem({ at: "gift", text: "Please type the free gift with 3 letters or more." });
          else setProblem({ at: "step", text: "Please choose the free gift." });
        }}
      >
        {GIFTS.map((g) => (
          <BigChoice
            key={g}
            selected={!draft.otherGift && draft.gift === g}
            onSelect={() => answer({ gift: g, otherGift: false })}
          >
            {g}
          </BigChoice>
        ))}
        <BigChoice selected={draft.otherGift} onSelect={() => answer({ otherGift: true })}>
          Something else
        </BigChoice>
        {draft.otherGift && (
          <Field label="Type the free gift" help="Example: Free haircut" error={problemAt("gift")}>
            {(props) => (
              <Input
                {...props}
                autoFocus
                value={draft.giftText}
                maxLength={MAX_GIFT}
                autoComplete="off"
                onChange={(e) => answer({ giftText: e.target.value })}
                className="border-zinc-500 bg-zinc-900 text-white"
              />
            )}
          </Field>
        )}
      </StepScreen>
    );
  }

  const selfScan = draft.stampMethod === "self_scan";
  const fieldProblem = problem?.at === "title" || problem?.at === "endsAt";

  return (
    <StepScreen
      key="check"
      {...steps.screen}
      question="Is this correct?"
      error={
        fieldProblem
          ? problem.at === "title"
            ? "Please check the card name in More options."
            : "Please check the last day in More options."
          : problem?.text
      }
      nextLabel="Make my stamp card"
      pending={saving}
      pendingLabel="Making your card…"
      onNext={save}
    >
      {problem?.at === "place" && <SecondaryLink href="/admin/business">Open My shop</SecondaryLink>}

      <div className="space-y-3 rounded-xl border-2 border-zinc-500 bg-zinc-900 p-4">
        <p className="text-2xl leading-tight font-bold break-words text-white">
          {draft.stamps} stamps = {gift}
        </p>
        <div className="space-y-2 text-base text-zinc-100">
          {shops.length > 1 && <p className="break-words">For {shop?.name}.</p>}
          {draft.welcomeStamp && <p>New customers get 1 extra stamp on their first visit.</p>}
          <p>
            {draft.giftDays === null
              ? "The gift can be used any time."
              : `The gift can be used for ${draft.giftDays} days.`}
          </p>
          {draft.endsAt && <p>The last day of this card is {longDate(draft.endsAt)}.</p>}
          {selfScan && <p>Customers scan by themselves. They need the TravelTomo app.</p>}
        </div>
      </div>

      {shops.length > 1 && (
        <SecondaryButton disabled={saving} onClick={() => steps.change("shop")}>
          Change the shop
        </SecondaryButton>
      )}
      <SecondaryButton disabled={saving} onClick={() => steps.change("stamps")}>
        Change the number of stamps
      </SecondaryButton>
      <SecondaryButton disabled={saving} onClick={() => steps.change("gift")}>
        Change the free gift
      </SecondaryButton>

      <MoreOptions reveal={fieldProblem}>
        {/* Disabled: no changes while the card is being saved. Enter: must not
            make the card while the owner is still typing in here. */}
        <fieldset
          disabled={saving}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault();
          }}
          className="min-w-0 space-y-6"
        >
          <Field label="Card name" help="Customers see this name." error={problemAt("title")}>
            {(props) => (
              <Input
                {...props}
                value={title}
                maxLength={MAX_NAME}
                autoComplete="off"
                onChange={(e) => answer({ title: e.target.value })}
                className="border-zinc-500 bg-zinc-900 text-white"
              />
            )}
          </Field>

          <Field
            label="Last day"
            help="Leave this empty if the card has no last day."
            error={problemAt("endsAt")}
          >
            {(props) => (
              <Input
                {...props}
                type="date"
                min={manilaToday()}
                value={draft.endsAt}
                onChange={(e) => answer({ endsAt: e.target.value })}
                className="border-zinc-500 bg-zinc-900 text-white [&::-webkit-calendar-picker-indicator]:filter-none"
              />
            )}
          </Field>

          <OptionGroup label="How long can they use the gift?">
            {GIFT_DAYS.map((days) => (
              <BigChoice
                key={String(days)}
                selected={draft.giftDays === days}
                onSelect={() => answer({ giftDays: days })}
              >
                {days === null ? "No time limit" : `${days} days`}
              </BigChoice>
            ))}
          </OptionGroup>

          <label className="flex min-h-12 items-start gap-3 text-base text-white">
            <input
              type="checkbox"
              checked={draft.welcomeStamp}
              onChange={(e) => answer({ welcomeStamp: e.target.checked })}
              className="mt-0.5 size-7 shrink-0 accent-red-600"
            />
            <span>
              <span className="font-semibold">Give new customers 1 extra stamp on their first visit</span>
              <span className="block text-zinc-300">More people finish a card that already has a stamp.</span>
            </span>
          </label>

          <OptionGroup label="How do customers get a stamp?">
            <BigChoice
              selected={!selfScan}
              onSelect={() => answer({ stampMethod: "staff_pin" })}
              help="Most shops choose this"
            >
              Staff give the stamp
            </BigChoice>
            <p className="text-base text-zinc-300">
              Staff tap to give up to 3 stamps on the cashier screen. Customers with the TravelTomo app hand over their
              phone, and staff type a 4-number code. Only people who buy get stamps.
            </p>
            <BigChoice selected={selfScan} onSelect={() => answer({ stampMethod: "self_scan" })}>
              Customers scan by themselves
            </BigChoice>
            <p className="text-base text-zinc-300">
              No staff needed, but customers must have the TravelTomo app. Anyone at your shop can get 1 stamp every 12
              hours, even without buying.
            </p>
          </OptionGroup>
        </fieldset>
      </MoreOptions>

      <MoreOptions title="See how the card looks">
        <StampCardAppPreview
          title={title}
          businessName={shop?.name}
          stampsRequired={draft.stamps}
          rewardTitle={gift}
          welcomeBonus={draft.welcomeStamp ? 1 : 0}
          stampMethod={draft.stampMethod}
          rewardValidDays={draft.giftDays}
        />
      </MoreOptions>
    </StepScreen>
  );
}

function OptionGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="mb-3 text-base font-semibold text-white">{label}</legend>
      {children}
    </fieldset>
  );
}
