"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Field,
  maybeSaved,
  Notice,
  PrimaryButton,
  SecondaryButton,
  tryAction,
} from "@/components/dashboard/merchant-ui";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { lookupCode, redeemCode, type CodePreview } from "@/lib/actions/redeemCode";

/**
 * "Type the customer's code": the one box for every TravelTomo code (place
 * prize, big prize, stamp card gift). Shows who it is and what to give, then
 * marks it as given in one tap. The result stays until the next code.
 */
export function RedeemCodeBox() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [preview, setPreview] = useState<CodePreview | null>(null);
  const [given, setGiven] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [giveError, setGiveError] = useState<string | null>(null);
  // A code whose "give" lost the connection: the server may have saved it.
  const [lostCode, setLostCode] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function reset() {
    setCode("");
    setPreview(null);
    setGiven(null);
    setError(null);
    setGiveError(null);
  }

  function check() {
    setPreview(null);
    setGiven(null);
    setError(null);
    setGiveError(null);
    start(async () => {
      const r = await tryAction(() => lookupCode(code));
      if ("error" in r) setError(r.error);
      else setPreview(r.preview);
    });
  }

  function give(p: CodePreview) {
    setGiveError(null);
    start(async () => {
      const r = await tryAction(() => redeemCode(p.code));
      if (!("error" in r)) {
        reset();
        setLostCode(null);
        setGiven(r.message);
        router.refresh();
        return;
      }
      if ("done" in r && r.done) {
        setPreview({ ...p, done: true, doneAt: null });
        return;
      }
      if (maybeSaved(r.error)) setLostCode(p.code);
      setGiveError(r.error);
    });
  }

  const canGive = preview && !preview.done && !preview.blockedReason;

  return (
    <Card className="border-zinc-600 bg-zinc-900">
      <CardContent className="space-y-4">
        <form
          noValidate
          className="max-w-xl space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!pending) check();
          }}
        >
          <Field
            label={<span className="text-xl">Type the customer&apos;s code</span>}
            help="It looks like K7Q2XM or TT-SC-1A2B3C."
            error={error}
          >
            {(props) => (
              <Input
                {...props}
                value={code}
                readOnly={pending}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                  setPreview(null);
                  setGiven(null);
                  setError(null);
                  setGiveError(null);
                }}
                autoCapitalize="characters"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                className="h-auto min-h-14 border-zinc-500 bg-zinc-800 font-mono text-2xl tracking-wider text-white"
              />
            )}
          </Field>
          {!canGive && (
            <PrimaryButton type="submit" pending={pending} pendingLabel="Checking…">
              Check code
            </PrimaryButton>
          )}
        </form>

        <div role="status" className="max-w-xl">
          {given && (
            <Notice tone="success">
              <p className="text-2xl leading-tight font-bold text-white">{given}</p>
            </Notice>
          )}
          {preview && (
            <div className="space-y-4 rounded-xl border border-zinc-600 bg-zinc-950 p-4">
              {preview.proofUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={preview.proofUrl}
                  alt="Photo from the traveler"
                  className="max-h-72 w-full rounded-lg object-contain"
                />
              )}
              <div className="space-y-1 break-words">
                <p className="text-2xl leading-tight font-bold text-white">{preview.reward}</p>
                <p className="text-lg text-white">For {preview.traveler}</p>
                <p className="text-base text-zinc-300">{preview.context}</p>
              </div>
              {preview.done ? (
                <AlreadyDone preview={preview} mayBeOurs={lostCode === preview.code} />
              ) : (
                preview.blockedReason && <Notice tone="warning">{preview.blockedReason}</Notice>
              )}
            </div>
          )}
        </div>

        {preview && (
          <div className="max-w-xl space-y-3">
            {giveError && <Notice tone="error">{giveError}</Notice>}
            {canGive && (
              <PrimaryButton
                pending={pending}
                pendingLabel="Saving…"
                onClick={() => give(preview)}
                className="bg-green-700 hover:bg-green-800"
              >
                Give this now
              </PrimaryButton>
            )}
            <SecondaryButton disabled={pending} onClick={reset}>
              {canGive ? "Do not give" : "Type another code"}
            </SecondaryButton>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function AlreadyDone({ preview, mayBeOurs }: { preview: CodePreview; mayBeOurs: boolean }) {
  const when =
    preview.doneAt &&
    new Date(preview.doneAt).toLocaleString("en-PH", {
      timeZone: "Asia/Manila",
      month: "long",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

  // Approving a visit in Check visits also marks its prize, so "already given"
  // would turn away a traveler who has not come to the shop yet.
  if (preview.kind === "stop") {
    return (
      <Notice tone="warning">
        <p>This visit is approved. If the customer does not have the prize yet, give it now.</p>
        {when && <p>Approved: {when}</p>}
      </Notice>
    );
  }
  return (
    <Notice tone="warning" title="Already given.">
      {when && <p>Given: {when}</p>}
      {mayBeOurs && <p>Your last try may have worked. If the customer does not have it yet, give it now.</p>}
    </Notice>
  );
}
