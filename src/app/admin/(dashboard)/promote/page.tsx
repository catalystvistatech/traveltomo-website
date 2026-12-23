"use client";

import { useEffect, useState, useTransition } from "react";
import {
  getActiveSubscription,
  listSubscriptionHistory,
  startSubscription,
  cancelSubscription,
} from "@/lib/actions/subscriptions";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sparkles, Crown, Star } from "lucide-react";
import { toast } from "sonner";
import { PageSkeleton } from "@/components/dashboard/page-skeleton";
import {
  formatTierPriceMonthly,
  PROMOTION_TIER_PRICES_CENTS,
} from "@/lib/constants/promotion-tiers";
import { detectUserCurrency, formatMoney } from "@/lib/currency";
import { getPhpFxRates } from "@/lib/actions/fx";

type Sub = Awaited<ReturnType<typeof getActiveSubscription>>;
type Row = Awaited<ReturnType<typeof listSubscriptionHistory>>[number];

const TIERS: {
  key: "basic" | "featured" | "premium";
  title: string;
  price: string;
  perks: string[];
  icon: React.ReactNode;
}[] = [
  {
    key: "basic",
    title: "Basic",
    price: formatTierPriceMonthly("basic"),
    icon: <Sparkles className="h-5 w-5" />,
    perks: [
      "Stay visible in recommendations",
      "Standard placement within radius",
      "Email support",
    ],
  },
  {
    key: "featured",
    title: "Featured",
    price: formatTierPriceMonthly("featured"),
    icon: <Star className="h-5 w-5" />,
    perks: [
      "Boosted position in the dice pool",
      "Featured badge on detail screen",
      "Priority support",
    ],
  },
  {
    key: "premium",
    title: "Premium",
    price: formatTierPriceMonthly("premium"),
    icon: <Crown className="h-5 w-5" />,
    perks: [
      "Top-of-list placement",
      "Appears in city-wide discovery carousel",
      "Dedicated success manager",
    ],
  },
];

export default function PromotePage() {
  const [active, setActive] = useState<Sub | null>(null);
  const [history, setHistory] = useState<Row[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [pending, startTransition] = useTransition();
  const [currency, setCurrency] = useState("PHP");
  const [fxRates, setFxRates] = useState<Record<string, number> | null>(null);

  // Approximate amount in the viewer's currency, or null when it's PHP /
  // there's no rate (so we just show the billed PHP price).
  function localPrice(tier: "basic" | "featured" | "premium"): string | null {
    if (currency === "PHP" || !fxRates) return null;
    const rate = fxRates[currency];
    if (!rate) return null;
    const php = PROMOTION_TIER_PRICES_CENTS[tier] / 100;
    return formatMoney(php * rate, currency);
  }

  async function reload() {
    setIsLoading(true);
    const [sub, hist] = await Promise.all([
      getActiveSubscription(),
      listSubscriptionHistory(),
    ]);
    setActive(sub);
    setHistory(hist);
    setIsLoading(false);
  }

  useEffect(() => {
    reload();
    setCurrency(detectUserCurrency());
    getPhpFxRates().then(setFxRates);
  }, []);

  if (isLoading) return <PageSkeleton variant="form" />;

  function handleStart(tier: "basic" | "featured" | "premium") {
    startTransition(async () => {
      const r = await startSubscription({ tier, months: 1 });
      if ("error" in r) {
        const err = r.error as Record<string, unknown>;
        toast.error(
          "_form" in err ? (err._form as string[])[0] : "Could not start"
        );
        return;
      }
      const invoice = "invoice" in r ? r.invoice : undefined;
      if (invoice?.mock) {
        toast.success("Promotion activated (mock payment).", {
          description: "You'll appear in recommendations immediately.",
          action: {
            label: "Open invoice",
            onClick: () => window.open(invoice.url, "_blank"),
          },
        });
      } else if (invoice?.url) {
        toast.message("Redirecting to Xendit...", {
          description: "Complete payment to activate the promotion.",
        });
        window.location.href = invoice.url;
        return;
      } else {
        toast.success("Promotion started.");
      }
      await reload();
    });
  }

  function handleCancel(id: string) {
    if (!confirm("Cancel this subscription?")) return;
    startTransition(async () => {
      const r = await cancelSubscription(id);
      if ("error" in r) toast.error(r.error as string);
      else {
        toast.success("Cancelled");
        await reload();
      }
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white"><span className="for-staff">Promote my Business</span><span className="for-shop">Promotions</span></h1>
        <p className="text-zinc-400 mt-1">
          You do not have to pay. Travelers can see an approved shop with a
          quest that is on, even without a promotion.
        </p>
        {currency !== "PHP" && (
          <p className="text-xs text-zinc-500 mt-1">
            Billed in PHP. Amounts in {currency} are approximate.
          </p>
        )}
      </div>

      {active && (
        <Card className="bg-green-900/20 border-green-900">
          <CardHeader>
            <CardTitle className="text-white capitalize flex items-center gap-2">
              {(active as Record<string, unknown>).tier as string} plan active
              <Badge className="bg-green-600 text-white">Active</Badge>
            </CardTitle>
            <CardDescription className="text-zinc-300">
              Ends{" "}
              {new Date(
                (active as Record<string, unknown>).ends_at as string
              ).toLocaleDateString()}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="outline"
              onClick={() =>
                handleCancel((active as Record<string, unknown>).id as string)
              }
              disabled={pending}
              className="border-zinc-700 text-zinc-300"
            >
              Cancel Promotion
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        {TIERS.map((t) => (
          <Card key={t.key} className="bg-zinc-900 border-zinc-800">
            <CardHeader>
              <div className="flex items-center gap-2 text-white">
                {t.icon}
                <CardTitle className="text-white">{t.title}</CardTitle>
              </div>
              <CardDescription className="text-zinc-400">
                {t.price}
                {localPrice(t.key) && (
                  <span className="ml-1 text-zinc-500">
                    ({"\u2248"} {localPrice(t.key)})
                  </span>
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <ul className="text-sm text-zinc-300 space-y-2 list-disc list-inside">
                {t.perks.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              <Button
                onClick={() => handleStart(t.key)}
                disabled={pending}
                className="w-full bg-red-600 hover:bg-red-700 text-white"
              >
                {active ? "Switch to this tier" : "Start Promotion"}
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      {history.length > 0 && (
        <Card className="bg-zinc-900 border-zinc-800">
          <CardHeader>
            <CardTitle className="text-white text-base">History</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="divide-y divide-zinc-800">
              {history.map((h) => {
                const r = h as Record<string, unknown>;
                const isExpired =
                  new Date(r.ends_at as string).getTime() < Date.now();
                const isLive = (r.status as string) === "active" && !isExpired;
                const label =
                  (r.status as string) === "active" && isExpired
                    ? "expired"
                    : (r.status as string);
                return (
                  <div
                    key={r.id as string}
                    className="flex items-center justify-between py-3 text-sm"
                  >
                    <span className="capitalize text-zinc-200">
                      {r.tier as string}
                    </span>
                    <span className="text-zinc-500">
                      {new Date(r.starts_at as string).toLocaleDateString()}
                      {" \u2013 "}
                      {new Date(r.ends_at as string).toLocaleDateString()}
                    </span>
                    <Badge
                      variant="outline"
                      className={
                        isLive
                          ? "border-green-600 text-green-400"
                          : "border-zinc-700 text-zinc-400"
                      }
                    >
                      {label}
                    </Badge>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      <p className="text-xs text-zinc-500">
        Note: payments are deferred in this build. Subscriptions are created
        immediately with a dev external reference so you can test the
        recommendation logic end-to-end.
      </p>
    </div>
  );
}
