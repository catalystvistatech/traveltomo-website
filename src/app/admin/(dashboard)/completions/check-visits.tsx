"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, X, ZoomIn } from "lucide-react";
import {
  BigChoice,
  ConfirmDialog,
  DoneScreen,
  Field,
  FieldError,
  MoreOptions,
  Notice,
  PleaseWait,
  PrimaryButton,
  PrimaryLink,
  SecondaryButton,
  SecondaryLink,
  tryAction,
} from "@/components/dashboard/merchant-ui";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { approveVisit, findVisitByCode, refuseVisit, type Visit, type VisitAnswer } from "@/lib/actions/visits";

const REASONS = ["Photo is not clear", "Wrong place", "Not a real visit"];
const SOMETHING_ELSE = "Something else";

type Result = {
  visit: Visit;
  answer: Extract<VisitAnswer, { answer: string }>["answer"];
  /** The reason sent to the traveler. */
  reason?: string;
  /** Someone else had already given the other answer. */
  alreadyAnswered: boolean;
};

function when(iso: string) {
  return new Date(iso).toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    dateStyle: "long",
    timeStyle: "short",
  });
}

/** One waiting visit at a time, for shop owners. */
export function CheckVisits({
  visits,
  total,
  answered,
}: {
  /** Waiting visits, oldest first. The server loads them again after each answer. */
  visits: Visit[];
  /** How many are waiting, which can be more than `visits` holds. */
  total: number;
  answered: Visit[];
}) {
  const router = useRouter();
  const headingRef = useRef<HTMLHeadingElement>(null);

  const [answeredIds, setAnsweredIds] = useState<string[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  // A visit opened by its code. It may be further down than `visits` goes.
  const [found, setFound] = useState<Visit | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  // Kept on screen while its answer is saved: the refreshed list can arrive
  // first, and must not swap in the next visit for a moment.
  const [saving, setSaving] = useState<Visit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [askingWhy, setAskingWhy] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [otherReason, setOtherReason] = useState("");

  const waiting = visits.filter((v) => !answeredIds.includes(v.id));
  const left = total - (visits.length - waiting.length);
  const position = Math.max(
    waiting.findIndex((v) => v.id === currentId),
    0
  );
  const visit: Visit | undefined = saving ?? found ?? waiting[position];
  const pending = saving !== null;

  // Reads out each new visit, but leaves the focus alone when the page opens.
  const shown = result ? null : (visit?.id ?? "none");
  const lastShown = useRef(shown);
  useEffect(() => {
    if (lastShown.current === shown) return;
    lastShown.current = shown;
    if (!shown) return;
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [shown]);

  function open(id: string | null, byCode: Visit | null = null) {
    setCurrentId(id);
    setFound(byCode);
    setError(null);
    setReason(null);
    setOtherReason("");
  }

  function saved(done: Visit, answer: Result["answer"], wanted: Result["answer"], sentReason?: string) {
    setResult({ visit: done, answer, reason: sentReason, alreadyAnswered: answer !== wanted });
    setAnsweredIds((ids) => [...ids, done.id]);
    // Next is the one after this, not a visit that was skipped earlier.
    const at = waiting.findIndex((v) => v.id === done.id);
    open(at === -1 ? currentId : (waiting[at + 1]?.id ?? null));
  }

  async function approve(target: Visit) {
    setSaving(target);
    setError(null);
    const r = await tryAction(() => approveVisit(target.id));
    setSaving(null);
    if ("error" in r) setError(r.error);
    else saved(target, r.answer, "verified");
  }

  async function refuse(target: Visit) {
    const text = reason === SOMETHING_ELSE ? otherReason.trim() : reason;
    if (!text) return reason ? "Please type the reason." : "Please choose a reason.";
    setSaving(target);
    const r = await tryAction(() => refuseVisit(target.id, text));
    setSaving(null);
    if ("error" in r) return r.error;
    saved(target, r.answer, "rejected", text);
  }

  if (result) {
    const name = result.visit.traveler ?? "the traveler";
    const approved = result.answer === "verified";
    return (
      <DoneScreen
        title={
          result.alreadyAnswered
            ? "This visit already has an answer."
            : approved
              ? "Approved."
              : "Not approved."
        }
        message={
          result.alreadyAnswered ? (
            <p>{approved ? "It was already approved." : "It was not approved."} We did not change it.</p>
          ) : approved ? (
            result.visit.prize ? (
              <div className="space-y-3">
                <p>
                  Give this prize when {name} comes to your shop: <strong>{result.visit.prize}</strong>.
                </p>
                <p>
                  {result.visit.traveler ? `${name}'s phone` : "The traveler's phone"} will say Claimed and
                  will not show a code. That is OK. To find the name, open the cashier screen and tap
                  &quot;Customer has no code?&quot;.
                </p>
              </div>
            ) : (
              <p>We sent a message to {name}.</p>
            )
          ) : (
            <p>
              We told {name} why: {result.reason}
            </p>
          )
        }
      >
        {left > 0 ? (
          <PrimaryButton
            onClick={() => {
              setResult(null);
              if (waiting.length === 0) router.refresh();
            }}
          >
            Next visit
          </PrimaryButton>
        ) : (
          <>
            <p className="text-lg text-zinc-200">No more visits to check. You are done.</p>
            <PrimaryLink href="/admin">Go to Home</PrimaryLink>
          </>
        )}
      </DoneScreen>
    );
  }

  return (
    <div className="mx-auto w-full max-w-lg space-y-8">
      {visit ? (
        <section className="space-y-5">
          <div className="space-y-2">
            <p className="text-base font-medium text-zinc-300">
              {found
                ? `Code ${found.code}`
                : `Check visits: ${answeredIds.length + position + 1} of ${answeredIds.length + left}`}
            </p>
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="text-2xl leading-tight font-bold break-words text-white outline-none sm:text-3xl"
            >
              {visit.traveler ?? "A traveler"} visited {visit.place}
            </h1>
            <p className="text-base text-zinc-300" suppressHydrationWarning>
              {when(visit.visitedAt)}
            </p>
          </div>

          <VisitPhoto key={visit.id} visit={visit} />

          <p className="text-lg break-words text-white">
            Prize: <strong>{visit.prize ?? "None"}</strong>
          </p>

          <div className="space-y-3">
            <FieldError>{error}</FieldError>
            <PrimaryButton
              onClick={() => approve(visit)}
              pending={pending}
              className="bg-green-700 hover:bg-green-800"
            >
              <Check className="size-6" aria-hidden />
              Yes, approve
            </PrimaryButton>
            <SecondaryButton
              onClick={() => {
                setError(null);
                setAskingWhy(true);
              }}
              disabled={pending}
            >
              <X className="size-6" aria-hidden />
              No, do not approve
            </SecondaryButton>
            {found ? (
              <SecondaryButton onClick={() => open(currentId)} disabled={pending}>
                Back to the other visits
              </SecondaryButton>
            ) : (
              waiting.length > 1 && (
                <SecondaryButton
                  onClick={() => open(waiting[(position + 1) % waiting.length].id)}
                  disabled={pending}
                >
                  I am not sure. Show the next visit
                </SecondaryButton>
              )
            )}
          </div>

          <ConfirmDialog
            open={askingWhy}
            onOpenChange={setAskingWhy}
            title="Why not?"
            description={`We will send your reason to ${visit.traveler ?? "the traveler"}.`}
            confirmLabel="Do not approve"
            cancelLabel="Go back"
            onConfirm={() => refuse(visit)}
          >
            {[...REASONS, SOMETHING_ELSE].map((choice) => (
              <BigChoice key={choice} selected={reason === choice} onSelect={() => setReason(choice)}>
                {choice}
              </BigChoice>
            ))}
            {reason === SOMETHING_ELSE && (
              <Field label="Type the reason">
                {(props) => (
                  <Textarea
                    {...props}
                    value={otherReason}
                    onChange={(e) => setOtherReason(e.target.value)}
                    maxLength={300}
                    className="bg-zinc-800 text-white"
                  />
                )}
              </Field>
            )}
          </ConfirmDialog>
        </section>
      ) : left > 0 ? (
        <PleaseWait />
      ) : (
        <section className="space-y-5">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="text-2xl leading-tight font-bold text-white outline-none sm:text-3xl"
          >
            No visits to check. You are done.
          </h1>
          <PrimaryLink href="/admin">Go to Home</PrimaryLink>
        </section>
      )}

      <MoreOptions>
        <FindByCode onFound={(v) => open(currentId, v)} />
        <div className="space-y-3 border-t border-zinc-700 pt-4">
          <h2 className="text-lg font-semibold text-white">Your last 10 answers</h2>
          {answered.length === 0 ? (
            <p className="text-base text-zinc-300">No answers yet.</p>
          ) : (
            <ul className="divide-y divide-zinc-700">
              {answered.map((v) => (
                <li key={v.id} className="py-3 text-base text-zinc-200">
                  <p className="font-semibold break-words text-white">
                    {v.traveler ?? "A traveler"}, {v.place}
                  </p>
                  {v.prize && <p>Prize: {v.prize}</p>}
                  <p className={v.status === "verified" ? "text-green-400" : "text-red-300"}>
                    {v.status === "verified" ? "Approved" : "Not approved"}
                  </p>
                  <p className="text-zinc-300" suppressHydrationWarning>
                    {when(v.answeredAt ?? v.visitedAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <SecondaryLink href="/admin/claims">See all past visits</SecondaryLink>
        </div>
      </MoreOptions>
    </div>
  );
}

/** The traveler's photo. Tapping it opens a bigger one that can be moved around. */
function VisitPhoto({ visit }: { visit: Visit }) {
  const [big, setBig] = useState(false);
  const [failed, setFailed] = useState(false);
  const alt = `Photo from ${visit.traveler ?? "the traveler"} at ${visit.place}`;

  if (!visit.photoUrl) {
    return (
      <Notice title="There is no photo for this visit.">
        {visit.hasLocation && <p>The traveler&apos;s phone sent its location.</p>}
      </Notice>
    );
  }
  if (failed) {
    return (
      <Notice tone="warning" title="We could not show the photo.">
        <p>Check your internet, then try again.</p>
        <SecondaryButton onClick={() => setFailed(false)}>Show the photo again</SecondaryButton>
      </Notice>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setBig(true)}
        className="block w-full overflow-hidden rounded-2xl border border-zinc-600 bg-zinc-900 text-white"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={visit.photoUrl}
          alt={alt}
          onError={() => setFailed(true)}
          className="h-72 w-full object-contain sm:h-96"
        />
        <span className="flex min-h-12 items-center justify-center gap-2 border-t border-zinc-600 px-3 py-2 text-base font-semibold">
          <ZoomIn className="size-5 shrink-0" aria-hidden />
          Make the photo bigger
        </span>
      </button>

      <Dialog open={big} onOpenChange={setBig}>
        <DialogContent
          showCloseButton={false}
          className="max-w-[calc(100%-1rem)] border border-zinc-600 bg-zinc-900 p-3 sm:max-w-4xl"
        >
          <DialogTitle className="sr-only">{alt}</DialogTitle>
          <SecondaryButton onClick={() => setBig(false)}>Close the photo</SecondaryButton>
          {/* A wide photo stays this tall and scrolls sideways, so it really is bigger on a phone. */}
          <div className="min-w-0 overflow-auto rounded-lg">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={visit.photoUrl} alt={alt} className="mx-auto h-[70dvh] w-auto max-w-none" />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function FindByCode({ onFound }: { onFound: (visit: Visit) => void }) {
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [giftCode, setGiftCode] = useState(false);
  const [answeredVisit, setAnsweredVisit] = useState<Visit | null>(null);

  function clearAnswer() {
    setError(null);
    setGiftCode(false);
    setAnsweredVisit(null);
  }

  async function find(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    clearAnswer();
    setPending(true);
    const r = await tryAction(() => findVisitByCode(code));
    setPending(false);
    if ("error" in r) setError(r.error);
    else if ("giftCode" in r) setGiftCode(true);
    else if (r.visit.status === "pending") onFound(r.visit);
    else setAnsweredVisit(r.visit);
  }

  return (
    <form noValidate onSubmit={find} className="space-y-3">
      <Field label="Find a visit by its code" help="The traveler can show you the code in the app." error={error}>
        {(props) => (
          <Input
            {...props}
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              clearAnswer();
            }}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="bg-zinc-800 text-lg text-white uppercase"
          />
        )}
      </Field>
      <SecondaryButton type="submit" pending={pending}>
        Find
      </SecondaryButton>
      <div role="status" className="space-y-3">
        {giftCode && (
          <Notice title="This code is for a gift.">
            <p>Use it on the cashier screen.</p>
            <SecondaryLink href="/admin/counter">Open the cashier screen</SecondaryLink>
          </Notice>
        )}
        {answeredVisit && (
          <Notice
            tone={answeredVisit.status === "verified" ? "success" : "info"}
            title={answeredVisit.status === "verified" ? "You approved this visit." : "This visit was not approved."}
          >
            <p>
              {answeredVisit.traveler ?? "A traveler"} visited {answeredVisit.place}
            </p>
            {answeredVisit.prize && <p>Prize: {answeredVisit.prize}</p>}
          </Notice>
        )}
      </div>
    </form>
  );
}
