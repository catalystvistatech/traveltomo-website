import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { resolveMerchantScope } from "@/lib/actions/scope";
import { listMerchantBusinesses } from "@/lib/actions/travelChallenges";
import { loadCounterQueue } from "@/lib/counter";
import { CounterView } from "./counter-view";
import "../(dashboard)/merchant-ui.css";

// Full screen on purpose: it lives on a phone or tablet beside the till, so
// it sits outside the (dashboard) layout and its sidebar.

export const metadata: Metadata = { title: "Cashier screen" };

export default async function CounterPage() {
  const scope = await resolveMerchantScope();
  if (!scope) redirect("/admin/login");
  if (scope.actor.role === "user") redirect("/admin");
  const [queue, businesses] = await Promise.all([
    loadCounterQueue(scope.merchantId),
    // Only for the shop's name; the cashier can work without it.
    listMerchantBusinesses().catch(() => []),
  ]);
  return (
    <CounterView
      initialQueue={queue}
      shopName={businesses.length === 1 ? businesses[0].name : "Cashier screen"}
      merchant={scope.actor.role === "merchant"}
    />
  );
}
