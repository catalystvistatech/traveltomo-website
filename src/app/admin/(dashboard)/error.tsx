"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AlertTriangle } from "lucide-react";

/**
 * Dashboard-wide error boundary. Replaces the generic Next.js
 * "An error occurred in the Server Components render" production
 * message with an actionable UI that gives the user a way to retry
 * and shows the digest so we can correlate Vercel logs.
 */
export default function DashboardError({
  error,
  unstable_retry: retry,
}: {
  error: Error & { digest?: string };
  /** Loads the page again. `reset` only redraws it with the same failure. */
  unstable_retry: () => void;
}) {
  useEffect(() => {
    // Surface to the browser console so devs can see something even in
    // production - the digest stays attached to the underlying logs.
    console.error("[dashboard error]", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <Card className="w-full max-w-lg bg-zinc-900 border-zinc-800">
        <CardContent className="space-y-4 py-10 text-center">
          <div className="flex justify-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-600/15">
              <AlertTriangle className="h-6 w-6 text-red-400" />
            </div>
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-white">
              This page did not open.
            </h2>
            <p className="text-sm text-zinc-400">
              Please try again. If it still does not open, ask us for help
              {error.digest ? " and send us the code below" : ""}.
            </p>
          </div>
          {error.digest && (
            <p className="font-mono text-xs text-zinc-500">
              Code: {error.digest}
            </p>
          )}
          {/* Standard buttons: merchant-ui.css enlarges them for shop owners only. */}
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <Button
              onClick={retry}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              Try again
            </Button>
            {/* A full page load, so a broken page state is not carried over. */}
            <Button
              variant="outline"
              onClick={() => (window.location.href = "/admin")}
              className="border-zinc-700 text-zinc-300 hover:bg-zinc-800"
            >
              Go to Home
            </Button>
            <Link
              href="/help"
              data-slot="button"
              className={buttonVariants({
                variant: "outline",
                className: "border-zinc-700 text-zinc-300 hover:bg-zinc-800",
              })}
            >
              Get help
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
