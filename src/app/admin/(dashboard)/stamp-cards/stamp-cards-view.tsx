"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ConfirmDialog,
  FieldError,
  MoreOptions,
  Notice,
  PrimaryLink,
  SecondaryButton,
  SecondaryLink,
  tryAction,
} from "@/components/dashboard/merchant-ui";
import { StampCard3D } from "@/components/stamp-card-3d";
import { rotateStampCardPin, setStampCardStatus, type StampCardRow } from "@/lib/actions/stampCards";

export function StampCardsView({ cards }: { cards: StampCardRow[] }) {
  // Kept here because a stopped card leaves the list.
  const [stopped, setStopped] = useState<string | null>(null);

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-3xl font-bold text-white">Stamp cards</h1>
        <p className="text-base text-zinc-300">Customers collect stamps and get a free gift.</p>
      </div>

      <div role="status">
        {stopped && <Notice tone="success">You stopped this card: {stopped}</Notice>}
      </div>

      {cards.length === 0 ? (
        <section className="space-y-4 rounded-2xl border border-zinc-600 bg-zinc-900 p-5">
          <h2 className="text-xl font-bold text-white">You have no stamp card yet.</h2>
          <PrimaryLink href="/admin/stamp-cards/new">Make a stamp card</PrimaryLink>
        </section>
      ) : (
        <>
          {cards.map((card) => (
            <CardItem key={card.id} card={card} onStopped={() => setStopped(card.title)} />
          ))}
          <div className="space-y-3">
            <SecondaryLink href="/admin/counter">Open the cashier screen</SecondaryLink>
            <SecondaryLink href="/admin/stamp-cards/new">Make another stamp card</SecondaryLink>
          </div>
        </>
      )}
    </div>
  );
}

function count(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

function CardItem({ card, onStopped }: { card: StampCardRow; onStopped: () => void }) {
  const router = useRouter();
  const [saving, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  const paused = !card.ended && card.status === "paused";
  const live = !card.ended && card.status === "active";
  const lastDay =
    card.ends_at &&
    new Date(card.ends_at).toLocaleDateString("en-PH", {
      timeZone: "Asia/Manila",
      month: "long",
      day: "numeric",
      year: "numeric",
    });

  function setStatus(status: "active" | "paused") {
    setError(null);
    start(async () => {
      const result = await tryAction(() => setStampCardStatus(card.id, status));
      if ("error" in result) setError(result.error);
      else router.refresh();
    });
  }

  return (
    <section className="space-y-4 rounded-2xl border border-zinc-600 bg-zinc-900 p-4 sm:p-5">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 className="min-w-0 text-xl font-bold break-words text-white">{card.title}</h2>
          <span
            className={`rounded-full px-3 py-1 text-base font-semibold ${
              live ? "bg-green-900 text-green-200" : paused ? "bg-yellow-900 text-yellow-100" : "bg-zinc-700 text-white"
            }`}
          >
            {live ? "On" : paused ? "Paused" : "Ended"}
          </span>
        </div>
        <p className="text-lg font-semibold break-words text-white">
          {card.stamps_required} stamps = {card.reward_title}
        </p>
        <p className="text-base text-zinc-300">
          {count(card.stats.collectors, "customer", "customers")},{" "}
          {count(card.stats.freebiesGiven, "gift given", "gifts given")}
        </p>
        {lastDay && (
          <p className="text-base text-zinc-300">
            {card.ended ? "This card ended on" : "Last day:"} {lastDay}
          </p>
        )}
        {paused && (
          <p className="text-base text-yellow-200">
            Customers cannot get stamps now. To turn this card on again, open More options.
          </p>
        )}
      </div>

      <PrimaryLink href={`/admin/stamp-cards/${card.id}/poster`}>Print the poster</PrimaryLink>

      <MoreOptions>
        {card.stamp_method === "staff_pin" && card.staff_pin && <StaffCode cardId={card.id} pin={card.staff_pin} />}

        <dl className="grid gap-x-4 gap-y-2 rounded-xl border border-zinc-600 p-4 text-base sm:grid-cols-2">
          <Fact label="Customers" value={card.stats.collectors} />
          <Fact label="Stamps this week" value={card.stats.stampsThisWeek} />
          <Fact label="Gifts earned" value={card.stats.freebiesEarned} />
          <Fact label="Gifts given" value={card.stats.freebiesGiven} />
        </dl>

        <ul className="list-disc space-y-1 pl-5 text-base text-zinc-200">
          <li className="break-words">Shop: {card.business_name}</li>
          <li>
            {card.stamp_method === "staff_pin"
              ? "Staff give each stamp."
              : "Customers scan by themselves. They need the TravelTomo app."}
          </li>
          {card.welcome_bonus > 0 && (
            <li>New customers get {count(card.welcome_bonus, "extra stamp", "extra stamps")} on their first visit.</li>
          )}
          <li>
            {card.reward_valid_days
              ? `The gift can be used for ${count(card.reward_valid_days, "day", "days")}.`
              : "The gift can be used any time."}
          </li>
        </ul>

        <div className="space-y-2">
          <p className="text-base font-semibold text-white">How the card looks</p>
          <StampCard3D
            title={card.title}
            businessName={card.business_name}
            stampsRequired={card.stamps_required}
            filledStamps={card.welcome_bonus}
            rewardTitle={card.reward_title}
            welcomeBonus={card.welcome_bonus}
            stampMethod={card.stamp_method}
            rewardValidDays={card.reward_valid_days}
            ended={!live}
            endedLabel={paused ? "Paused" : "Ended"}
            compact
          />
        </div>

        <FieldError>{error}</FieldError>
        {live && (
          <SecondaryButton pending={saving} onClick={() => setStatus("paused")}>
            Pause this card
          </SecondaryButton>
        )}
        {paused && (
          <SecondaryButton pending={saving} onClick={() => setStatus("active")}>
            Turn this card on again
          </SecondaryButton>
        )}
        <SecondaryButton
          disabled={saving}
          onClick={() => setAsking(true)}
          className="border-red-400 text-red-200 dark:border-red-400"
        >
          Stop this card for good
        </SecondaryButton>
      </MoreOptions>

      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Stop this card for good?"
        description={
          <div className="space-y-2">
            <p className="break-words">{card.title}</p>
            <p>The printed poster will stop working. Customers lose the stamps on this card.</p>
            <p>If you may use this card again, pause it instead.</p>
          </div>
        }
        confirmLabel="Yes, stop this card"
        cancelLabel="No, keep this card"
        onConfirm={async () => {
          const result = await setStampCardStatus(card.id, "archived");
          if ("error" in result) return result.error;
          onStopped();
          router.refresh();
        }}
      />
    </section>
  );
}

function Fact({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-zinc-200">{label}</dt>
      <dd className="text-xl font-bold text-white">{value}</dd>
    </div>
  );
}

/** The 4-digit code staff type on a customer's phone, with a way to change it. */
function StaffCode({ cardId, pin }: { cardId: string; pin: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [newPin, setNewPin] = useState<string | null>(null);

  return (
    <div className="space-y-3 rounded-xl border border-zinc-600 p-4">
      <div role="status">
        <p className="text-base font-semibold text-white">{newPin ? "Your new staff code" : "Staff code"}</p>
        <p className="font-mono text-3xl font-bold tracking-[0.3em] text-white">{newPin ?? pin}</p>
      </div>
      <p className="text-base text-zinc-300">
        For customers who use the TravelTomo app. Staff type it on the customer&apos;s phone. Do not show it to
        customers.
      </p>
      <SecondaryButton onClick={() => setAsking(true)}>Make a new code</SecondaryButton>

      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Make a new staff code?"
        description="The old code stops working right away. Tell your staff the new code."
        confirmLabel="Yes, make a new code"
        onConfirm={async () => {
          const result = await rotateStampCardPin(cardId);
          if ("error" in result) return result.error;
          setNewPin(result.pin);
          router.refresh();
        }}
      />
    </div>
  );
}
