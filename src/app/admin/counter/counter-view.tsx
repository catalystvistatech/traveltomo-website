"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { answerStampRequest, type CounterResult } from "@/lib/actions/counter";
import { RedeemCodeBox } from "@/components/dashboard/redeem-code-box";
import type { CounterRequest } from "@/lib/counter";
import { ApprovedVisits } from "./approved-visits";

const POLL_MS = 3000;
const UNDO_MS = 2 * 60_000;
/** How long "isn't waiting any more" shows before the next customer appears. */
const GONE_MS = 3000;
const OFFLINE = "No connection. Please try again.";

// The ring sits outside the button, so it must stand out from what is behind
// it. Marked important because merchant-ui.css sets a white ring everywhere.
const ring = "focus-visible:outline-3 focus-visible:outline-offset-2";
const ringOnLight = `${ring} focus-visible:outline-[#0B0B0B]!`;
const ringOnDark = `${ring} focus-visible:outline-white!`;

type Done = { request: CounterRequest; message: string };

type Answer = CounterResult | { error: string; lost?: boolean };

/**
 * Sends one answer, trying again when the connection drops. The server returns
 * the first result for a repeated tap, so nothing is ever given twice.
 */
async function send(input: Parameters<typeof answerStampRequest>[0]): Promise<Answer> {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 1000));
    try {
      return await answerStampRequest(input);
    } catch {
      // Lost on the way there or back; ask again.
    }
  }
  return { error: OFFLINE, lost: true };
}

function summary(r: CounterRequest, action: "grant" | "decline", result: CounterResult): string {
  if (action === "decline") return `Nothing given to ${r.name}`;
  if (r.kind === "redeem") return `${r.name} got ${r.reward}`;
  if (result.freebies > 0) return `${r.name} filled the card and earned ${r.reward}`;
  return `${r.name} has ${result.stamps} of ${result.required} stamps`;
}

export function CounterView({
  initialQueue,
  shopName,
  merchant,
}: {
  initialQueue: CounterRequest[];
  shopName: string;
  /** Shop owners get the larger text of merchant-ui.css; staff do not. */
  merchant: boolean;
}) {
  const [queue, setQueue] = useState(initialQueue);
  const [problem, setProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [typing, setTyping] = useState(false);
  const [noCode, setNoCode] = useState(false);
  // The customer on screen. Only staff, or a pause after they leave, changes
  // it, so a tap can't land on someone who just slid into their place.
  const [shown, setShown] = useState<CounterRequest | null>(initialQueue[0] ?? null);
  const [busy, start] = useTransition();
  // Ignore a poll that left before the latest tap, or it would bring back
  // the customer who was just answered.
  const version = useRef(0);

  const refresh = useCallback(async () => {
    const asked = version.current;
    try {
      const res = await fetch("/admin/counter/queue", { cache: "no-store" });
      if (res.redirected || res.status === 401) {
        setProblem("You've been signed out. Reload this page to sign in.");
        return;
      }
      if (!res.ok) throw new Error();
      const { queue: fresh } = await res.json();
      if (asked === version.current) {
        setQueue(fresh);
        setShown((s) => s ?? fresh[0] ?? null);
      }
      setProblem(null);
    } catch {
      setProblem("No connection. Trying again…");
    }
  }, []);

  useEffect(() => {
    const poll = setInterval(() => !document.hidden && refresh(), POLL_MS);
    // Keep the counter phone awake where the browser allows it.
    let lock: WakeLockSentinel | null = null;
    const wake = async () => {
      if (document.hidden) return;
      refresh();
      lock = (await navigator.wakeLock?.request("screen").catch(() => null)) ?? null;
    };
    wake();
    document.addEventListener("visibilitychange", wake);
    return () => {
      clearInterval(poll);
      document.removeEventListener("visibilitychange", wake);
      lock?.release().catch(() => {});
    };
  }, [refresh]);

  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(null), UNDO_MS);
    return () => clearTimeout(t);
  }, [done]);

  // While an answer is on its way, a poll may already have dropped them.
  const current = queue.find((r) => r.id === shown?.id) ?? (busy ? shown : null);
  const gone = shown && !current ? shown : null;
  const others = queue.filter((r) => r.id !== current?.id);

  // Read through a ref: every poll makes a new queue, which would restart the
  // timer and leave the message up forever.
  const latestQueue = useRef(queue);
  useEffect(() => {
    latestQueue.current = queue;
  }, [queue]);
  useEffect(() => {
    if (!gone || busy) return;
    const t = setTimeout(() => setShown(latestQueue.current[0] ?? null), GONE_MS);
    return () => clearTimeout(t);
  }, [gone, busy]);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 8000);
    return () => clearTimeout(t);
  }, [error]);

  function answer(r: CounterRequest, action: "grant" | "decline", count = 1) {
    setError(null);
    start(async () => {
      const result = await send({ id: r.id, action, count });
      version.current++;
      if ("error" in result) setError(result.error);
      else {
        const rest = queue.filter((x) => x.id !== r.id);
        setQueue(rest);
        setShown(rest[0] ?? null);
        setDone({ request: r, message: summary(r, action, result) });
      }
      await refresh();
    });
  }

  function undo({ request }: Done) {
    setError(null);
    start(async () => {
      const result = await send({ id: request.id, action: "undo" });
      version.current++;
      if ("error" in result) {
        setError(result.error);
        if (!result.lost) setDone(null);
      } else {
        setDone(null);
        setQueue((q) => [request, ...q.filter((x) => x.id !== request.id)]);
        setShown(request);
      }
      await refresh();
    });
  }

  return (
    <div
      data-ui={merchant ? "merchant" : undefined}
      className="flex min-h-dvh flex-1 flex-col bg-white text-[#0B0B0B] [color-scheme:light]"
    >
      <header className="flex items-center justify-between gap-4 px-6 py-4">
        <strong className="min-w-0 truncate text-xl">{shopName}</strong>
        <Link href="/admin" className={`flex min-h-12 shrink-0 items-center text-lg font-semibold text-[#525B65] underline underline-offset-4 ${ringOnLight}`}>
          Home
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-3 px-3 pb-3">
        {[problem, error].map(
          (text) =>
            text && (
              <p key={text} role="alert" className="rounded-2xl bg-[#2A0709] px-5 py-3 text-white">
                {text}
              </p>
            )
        )}

        {current ? (
          <Request key={current.id} request={current} busy={busy} onAnswer={answer} />
        ) : gone ? (
          <section aria-live="polite" className="flex flex-1 flex-col gap-3 rounded-[2rem] bg-[#F1F3F5] p-6 pt-8">
            <p className="text-7xl leading-none font-bold text-[#525B65] tabular-nums">{gone.number}</p>
            <h1 className="text-4xl leading-tight font-bold text-balance [overflow-wrap:anywhere]">{gone.name} isn&apos;t waiting any more</h1>
          </section>
        ) : (
          <section className="flex flex-1 flex-col gap-3 rounded-[2rem] bg-[#F1F3F5] p-6 pt-8">
            <h1 className="text-4xl leading-tight font-bold text-balance">Nobody&apos;s waiting</h1>
            <p className="text-lg text-[#525B65]">When a customer scans your QR and asks for a stamp, they show up here. Keep this screen open.</p>
          </section>
        )}

        {others.length > 0 && (
          <div className="flex gap-2 overflow-x-auto" aria-label="Also waiting">
            {others.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setShown(r)}
                className={`min-h-14 shrink-0 rounded-2xl bg-[#F1F3F5] px-5 text-lg font-semibold ${ringOnLight}`}
              >
                <span className="tabular-nums">{r.number}</span> {r.name}
              </button>
            ))}
          </div>
        )}

        {done && (
          <div role="status" className="flex items-center justify-between gap-4 rounded-2xl bg-[#0B0B0B] py-2 pr-2 pl-5 text-lg text-white">
            <span className="min-w-0 [overflow-wrap:anywhere]">{done.message}</span>
            <button type="button" disabled={busy} onClick={() => undo(done)} className={`min-h-12 shrink-0 rounded-xl px-5 font-bold underline underline-offset-4 ${ringOnDark}`}>
              Undo
            </button>
          </div>
        )}

        <button
          type="button"
          aria-expanded={typing}
          onClick={() => setTyping((t) => !t)}
          className={`min-h-14 rounded-2xl border-2 border-[#0B0B0B] px-4 text-lg font-semibold ${ringOnLight}`}
        >
          {typing ? "Close the code box" : "Type a customer's code"}
        </button>
        {typing && (
          <div className="dark [color-scheme:dark]">
            <RedeemCodeBox />
          </div>
        )}
        <button
          type="button"
          aria-expanded={noCode}
          onClick={() => setNoCode((open) => !open)}
          className={`min-h-14 rounded-2xl border-2 border-[#0B0B0B] px-4 text-lg font-semibold ${ringOnLight}`}
        >
          {noCode ? "Close the list of approved visits" : "Customer has no code?"}
        </button>
        {noCode && <ApprovedVisits />}
      </main>
    </div>
  );
}

function Request({
  request: r,
  busy,
  onAnswer,
}: {
  request: CounterRequest;
  busy: boolean;
  onAnswer: (r: CounterRequest, action: "grant" | "decline", count?: number) => void;
}) {
  const freebie = r.kind === "redeem";
  const focus = freebie ? ringOnLight : ringOnDark;
  const more = Array.from({ length: Math.max(0, r.maxStamps - 1) }, (_, i) => i + 2);
  return (
    <section
      aria-live="polite"
      className={`flex flex-1 flex-col gap-6 rounded-[2rem] p-6 pt-7 ${freebie ? "bg-[#FCA581] text-[#2A0709]" : "bg-[#D12D34] text-white"}`}
    >
      <div className="space-y-2">
        <p className="text-7xl leading-none font-bold tabular-nums">{r.number}</p>
        <h1 className="text-4xl leading-[1.08] font-bold text-balance [overflow-wrap:anywhere]">
          {freebie ? `Give ${r.name}: ${r.reward}` : `${r.name} bought something?`}
        </h1>
        <p className="text-lg">
          Check their phone shows {r.number}.{" "}
          {!freebie &&
            (r.bonus > 0
              ? `First visit: ${r.bonus} welcome stamp${r.bonus === 1 ? "" : "s"} added too.`
              : `Has ${r.stamps} of ${r.required} stamps.`)}
        </p>
        <p className="text-lg [overflow-wrap:anywhere]">Card: {r.cardTitle}</p>
      </div>
      <div className="mt-auto space-y-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => onAnswer(r, "grant", 1)}
          className={`min-h-28 w-full rounded-3xl px-4 text-3xl font-bold disabled:opacity-60 ${focus} ${freebie ? "bg-[#2A0709] text-white" : "bg-white text-[#B1252D]"}`}
        >
          {freebie ? "Given" : "Give 1 stamp"}
        </button>
        {!freebie && more.length > 0 && (
          <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${Math.min(more.length, 4)}, minmax(0, 1fr))` }}>
            {more.map((n) => (
              <button
                key={n}
                type="button"
                disabled={busy}
                onClick={() => onAnswer(r, "grant", n)}
                className={`min-h-18 rounded-2xl border-2 border-white text-xl font-bold disabled:opacity-60 ${focus}`}
              >
                {more.length > 2 ? n : `${n} stamps`}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => onAnswer(r, "decline")}
          className={`min-h-13 w-full rounded-2xl text-lg font-semibold disabled:opacity-60 ${focus}`}
        >
          {freebie ? "Not now" : "Did not buy"}
        </button>
      </div>
    </section>
  );
}
