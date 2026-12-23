"use client";

import { useEffect, useState, useTransition } from "react";
import { askForFreebie, askForStamp, cancelMyRequest } from "@/lib/actions/guestStamps";
import type { GuestCard } from "@/lib/guestStamps";
import { StampCard3D } from "@/components/stamp-card-3d";

const POLL_MS = 3000;
/** After this long without an answer, suggest nudging the staff. */
const SLOW_MS = 45_000;

const primary =
  "min-h-14 w-full rounded-full bg-[#D12D34] px-6 text-lg font-bold text-white hover:bg-[#B1252D] disabled:opacity-60 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#FCA581]";
const quiet =
  "min-h-12 w-full rounded-full px-6 font-semibold text-white underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-[#FCA581]";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const CLOSED_TEXT = {
  Paused: "This card is paused right now.",
  Ended: "This card has ended.",
  "Not started": "This card hasn't started yet.",
};

function headline(card: GuestCard): { title: string; text: string } {
  const left = card.required - card.stamps;
  const toGo = card.closed
    ? `${CLOSED_TEXT[card.closed]}${card.freebies.length > 0 ? " You can still use your freebie." : ""}`
    : `${plural(left, "more stamp")} for ${card.reward}.`;
  if (card.pending) {
    return card.pending.kind === "redeem"
      ? { title: "Tell the staff your number", text: "They'll hand over your freebie." }
      : { title: "Tell the staff your number", text: "They'll add your stamp from their screen." };
  }
  if (card.answer?.granted && card.answer.kind === "redeem") return { title: "Enjoy!", text: card.closed ? toGo : `Your card starts fresh. ${toGo}` };
  if (card.answer?.granted) {
    const { added, bonus } = card.answer;
    if (card.freebies.length > 0 && card.stamps < added + bonus) return { title: "Card complete!", text: "Your freebie is ready below." };
    return {
      title: `${plural(added + bonus, "stamp")} added${card.guestName ? `, ${card.guestName}` : ""}!`,
      text: bonus > 0 ? `That includes ${plural(bonus, "welcome stamp")}. ${toGo}` : toGo,
    };
  }
  if (card.answer) return { title: "Not this time", text: "The staff didn't confirm it. Ask them if that's a mistake." };
  if (card.returning) return { title: `Welcome back${card.guestName ? `, ${card.guestName}` : ""}`, text: toGo };
  return {
    title: `${card.required} stamps, then ${card.reward}`,
    text: card.closed ? toGo : card.welcomeBonus > 0 ? `Your first visit comes with ${plural(card.welcomeBonus, "bonus stamp")}.` : "Get a stamp every time you buy something.",
  };
}

export function WebStampCard({
  code,
  initial,
  appStoreUrl,
}: {
  code: string;
  initial: GuestCard;
  appStoreUrl: string | null;
}) {
  const [card, setCard] = useState(initial);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const [busy, start] = useTransition();
  const waiting = card.pending !== null;
  // Keep checking after an answer too: staff can undo it for 2 minutes.
  const live = waiting || card.answer !== null;

  useEffect(() => {
    if (!live) return;
    let stopped = false;
    async function check() {
      if (document.hidden) return;
      try {
        const res = await fetch(`/s/${encodeURIComponent(code)}/state`, { cache: "no-store" });
        if (res.ok && !stopped) setCard((await res.json()).card);
      } catch {
        // Offline for a moment; the next check picks it up.
      }
    }
    const poll = setInterval(check, POLL_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      clearInterval(poll);
      document.removeEventListener("visibilitychange", check);
    };
  }, [live, code]);

  useEffect(() => {
    if (!waiting) return;
    const nudge = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(nudge);
      setSlow(false);
    };
  }, [waiting]);

  function run(action: () => ReturnType<typeof askForStamp>) {
    setError(null);
    start(async () => {
      const r = await action().catch(() => ({ error: "No connection. Please try again." }));
      if ("error" in r) setError(r.error);
      else setCard(r.card);
    });
  }

  const { title, text } = headline(card);
  const canAsk = !card.closed && !card.appOnly && !waiting;
  // Right after an answer the job is done; asking again is for the next visit.
  const justStamped = card.answer?.granted === true;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-7 px-6 pt-9 pb-7">
      <header className="space-y-2" aria-live="polite">
        <p className="text-lg font-semibold text-[#FCA581]">{card.shop}</p>
        <h1 className="text-4xl leading-[1.05] font-bold tracking-tight text-balance [overflow-wrap:anywhere]">{title}</h1>
        <p className="text-lg text-zinc-300">
          {text}
          {card.pending && <span className="sr-only"> Your number is {card.pending.number}.</span>}
        </p>
      </header>

      {card.pending ? (
        <div className="rounded-3xl bg-[#FCA581] px-6 py-8 text-center text-[#2A0709]">
          <p className="text-8xl leading-none font-bold tabular-nums">{card.pending.number}</p>
          <p className="mt-4 text-lg font-semibold">
            {slow ? "Still waiting. Ask the staff to open their TravelTomo counter screen." : "Keep this page open."}
          </p>
        </div>
      ) : (
        <StampCard3D
          title={card.title}
          businessName={card.shop}
          stampsRequired={card.required}
          filledStamps={card.stamps}
          rewardTitle={card.reward}
          welcomeBonus={card.returning ? 0 : card.welcomeBonus}
          methodLabel={card.appOnly ? "In the app" : "Staff stamp it"}
          rewardValidDays={card.rewardValidDays}
          ended={card.closed !== null}
          endedLabel={card.closed ?? undefined}
          justStampedIndex={card.answer?.granted && card.answer.kind === "stamp" && card.stamps > 0 ? card.stamps - 1 : null}
        />
      )}

      {!waiting &&
        card.freebies.map((f) => (
          <section key={f.id} className="space-y-4 rounded-3xl bg-[#FCA581] p-6 text-[#2A0709]">
            <div>
              <h2 className="text-2xl leading-tight font-bold [overflow-wrap:anywhere]">{f.title}</h2>
              <p>
                Code {f.code}
                {f.expiresAt &&
                  ` · use by ${new Date(f.expiresAt).toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" })}`}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => askForFreebie(code, f.id))}
              className="min-h-14 w-full rounded-full bg-[#2A0709] px-6 text-lg font-bold text-white disabled:opacity-60 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Use it now
            </button>
          </section>
        ))}

      <div className="mt-auto space-y-3">
        {error && (
          <p role="alert" className="rounded-2xl bg-zinc-800 px-4 py-3 text-[#FCA581]">
            {error}
          </p>
        )}
        {canAsk && (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => askForStamp(code, name));
            }}
          >
            {!card.guestName && (
              <div className="space-y-2">
                <label htmlFor="first-name" className="font-semibold">
                  Your first name
                </label>
                <input
                  id="first-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="given-name"
                  maxLength={40}
                  required
                  className="h-14 w-full rounded-2xl border border-zinc-500 bg-zinc-800 px-4 text-lg text-white focus-visible:outline-3 focus-visible:outline-[#FCA581]"
                />
              </div>
            )}
            <button type="submit" disabled={busy} className={justStamped ? quiet : primary}>
              {busy ? "Asking…" : justStamped ? "Bought something else? Ask again" : "Ask for my stamp"}
            </button>
            {!card.guestName && <p className="text-center text-zinc-400">No app and no password</p>}
          </form>
        )}
        {waiting && (
          <button type="button" disabled={busy} onClick={() => run(() => cancelMyRequest(code))} className={quiet}>
            Never mind
          </button>
        )}
        {card.appOnly && !card.closed && <AppOnly code={code} appStoreUrl={appStoreUrl} />}
        {card.returning && !waiting && !card.closed && (
          <p className="text-center text-zinc-400">
            Saved in this browser. Next visit, scan the QR with this phone again.
          </p>
        )}
        {!card.appOnly && !card.returning && !waiting && !card.closed && (
          <a href={`traveltomo://stamp?code=${encodeURIComponent(code)}`} className="block py-2 text-center text-zinc-300 underline underline-offset-4">
            I have the TravelTomo app
          </a>
        )}
      </div>
    </main>
  );
}

function AppOnly({ code, appStoreUrl }: { code: string; appStoreUrl: string | null }) {
  return (
    <div className="space-y-3 text-center">
      <p className="text-zinc-300">This shop&apos;s card is collected in the TravelTomo app.</p>
      <a href={`traveltomo://stamp?code=${encodeURIComponent(code)}`} className={`${primary} flex items-center justify-center`}>
        Open in TravelTomo
      </a>
      {appStoreUrl ? (
        <a href={appStoreUrl} className={`${quiet} flex items-center justify-center`}>
          Get it on the App Store
        </a>
      ) : (
        <p className="text-zinc-400">TravelTomo is coming soon to the App Store.</p>
      )}
    </div>
  );
}
