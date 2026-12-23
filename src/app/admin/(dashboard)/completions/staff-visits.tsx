"use client";

import { useEffect, useState, useTransition } from "react";
import {
  listPendingCompletions,
  verifyCompletion,
  rejectCompletion,
} from "@/lib/actions/completions";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { PageSkeleton } from "@/components/dashboard/page-skeleton";
import { RedeemCodeBox } from "@/components/dashboard/redeem-code-box";

type Row = Awaited<ReturnType<typeof listPendingCompletions>>[number];

const STATUS_CLASS: Record<string, string> = {
  pending: "border-yellow-600 text-yellow-400",
  verified: "border-green-600 text-green-400",
  rejected: "border-red-600 text-red-400",
};

/** The full list for admins and superadmins, across every shop. */
export function StaffVisits() {
  const [rows, setRows] = useState<Row[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [codeInput, setCodeInput] = useState("");
  const [pending, startTransition] = useTransition();
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const PAGE_SIZE = 50;

  async function reload() {
    setIsLoading(true);
    showFirst(await listPendingCompletions(PAGE_SIZE, 0));
  }

  function showFirst(first: Row[]) {
    setRows(first);
    setHasMore(first.length === PAGE_SIZE);
    setIsLoading(false);
  }

  async function loadMore() {
    setLoadingMore(true);
    const next = await listPendingCompletions(PAGE_SIZE, rows.length);
    setRows((prev) => [...prev, ...next]);
    setHasMore(next.length === PAGE_SIZE);
    setLoadingMore(false);
  }

  useEffect(() => {
    listPendingCompletions(PAGE_SIZE, 0).then(showFirst);
  }, []);

  if (isLoading) return <PageSkeleton variant="list" />;

  function handleVerify(id: string) {
    startTransition(async () => {
      const r = await verifyCompletion(id);
      if ("error" in r) toast.error(r.error as string);
      else {
        toast.success("Verified — reward released");
        await reload();
      }
    });
  }

  function handleReject(id: string) {
    const reason = prompt("Why are you rejecting this completion?");
    if (!reason) return;
    startTransition(async () => {
      const r = await rejectCompletion(id, reason);
      if ("error" in r) toast.error(r.error as string);
      else {
        toast.error("Rejected");
        await reload();
      }
    });
  }

  const matches = codeInput
    ? rows.filter((r) => {
        const rec = r as Record<string, unknown>;
        const code = rec.verification_code as string | null;
        return code?.toLowerCase().includes(codeInput.toLowerCase());
      })
    : rows;

  const pendingRows = matches.filter(
    (r) =>
      (r as Record<string, unknown>).verification_status === "pending"
  );
  const reviewedRows = matches.filter(
    (r) =>
      (r as Record<string, unknown>).verification_status !== "pending"
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Approve Visits</h1>
        <p className="text-zinc-400 mt-1">
          Travelers who finished a stop show up here. Check their photo, then
          approve to release their reward.
        </p>
      </div>

      <RedeemCodeBox />

      <Card className="bg-zinc-900 border-zinc-800">
        <CardHeader>
          <CardTitle className="text-white text-base">
            Find a visit in the list
          </CardTitle>
          <CardDescription className="text-zinc-400">
            Ask the user to show their code from the app, then verify below.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Input
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            placeholder="e.g. TT-VR-1a2b..."
            className="bg-zinc-800 border-zinc-700 text-white"
          />
        </CardContent>
      </Card>

      <div>
        <h2 className="text-sm font-semibold text-zinc-300 uppercase tracking-wide mb-3">
          Pending · {pendingRows.length}
        </h2>
        <div className="space-y-3">
          {pendingRows.length === 0 && (
            <p className="text-zinc-500 text-sm">Nothing to verify right now.</p>
          )}
          {pendingRows.map((r) => {
            const rec = r as Record<string, unknown>;
            const ch = rec.challenges as Record<string, unknown> | null;
            const rewards = (ch?.rewards as Record<string, unknown>[]) ?? [];
            const reward = rewards[0];
            const proofUrl = rec.proof_url as string | null;
            const hasGps = rec.gps_latitude != null;
            return (
              <Card
                key={rec.id as string}
                className="bg-zinc-900 border-zinc-800"
              >
                <CardContent className="pt-6">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-4">
                      {proofUrl ? (
                        <a
                          href={proofUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0"
                          title="Open full photo"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={proofUrl}
                            alt="Proof photo"
                            className="h-20 w-20 rounded-lg border border-zinc-700 object-cover"
                          />
                        </a>
                      ) : (
                        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 px-1 text-center text-[10px] text-zinc-500">
                          {hasGps ? "GPS check-in" : "No photo"}
                        </div>
                      )}
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white">
                            {(ch?.title as string) ?? "Challenge"}
                          </span>
                          <Badge
                            variant="outline"
                            className={STATUS_CLASS.pending}
                          >
                            pending
                          </Badge>
                        </div>
                        <p className="text-xs text-zinc-400 mt-1">
                          Code:{" "}
                          <span className="font-mono text-zinc-200">
                            {(rec.verification_code as string) ?? "--"}
                          </span>
                        </p>
                        {reward && (
                          <p className="text-xs text-zinc-500 mt-1">
                            Reward: {reward.title as string} (
                            {reward.discount_type as string}
                            {reward.discount_value
                              ? ` ${reward.discount_value}`
                              : ""}
                            )
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        disabled={pending}
                        onClick={() => handleVerify(rec.id as string)}
                        className="bg-green-600 hover:bg-green-700 text-white"
                      >
                        Verify
                      </Button>
                      <Button
                        size="sm"
                        disabled={pending}
                        variant="outline"
                        onClick={() => handleReject(rec.id as string)}
                        className="border-red-700 text-red-400"
                      >
                        Reject
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {reviewedRows.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-zinc-500 uppercase tracking-wide mb-3">
            Recently reviewed
          </h2>
          <div className="space-y-2">
            {reviewedRows.slice(0, 10).map((r) => {
              const rec = r as Record<string, unknown>;
              const status = rec.verification_status as string;
              const ch = rec.challenges as Record<string, unknown> | null;
              return (
                <div
                  key={rec.id as string}
                  className="flex items-center justify-between p-3 rounded-lg bg-zinc-900 border border-zinc-800 text-sm"
                >
                  <span className="text-zinc-300">{ch?.title as string}</span>
                  <Badge
                    variant="outline"
                    className={STATUS_CLASS[status] ?? STATUS_CLASS.pending}
                  >
                    {status}
                  </Badge>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {hasMore && (
        <div className="flex justify-center pt-2">
          <Button
            variant="outline"
            disabled={loadingMore}
            onClick={loadMore}
            className="border-zinc-700 text-zinc-200"
          >
            {loadingMore ? "Loading..." : "Load more"}
          </Button>
        </div>
      )}
    </div>
  );
}
