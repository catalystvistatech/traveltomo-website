import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { resolveMerchantScope } from "@/lib/actions/scope";
import { listMerchantBusinesses } from "@/lib/actions/travelChallenges";
import { loadCounterQueue } from "@/lib/counter";
import { CounterView } from "./counter-view";

// Full screen on purpose: it lives on a phone or tablet beside the till, so
// it sits outside the (dashboard) layout and its sidebar.

export const metadata: Metadata = { title: "Counter" };

export default async function CounterPage() {
  const scope = await resolveMerchantScope();
  if (!scope) redirect("/admin/login");
  if (scope.actor.role === "user") redirect("/admin");
  const [queue, businesses] = await Promise.all([loadCounterQueue(scope.merchantId), listMerchantBusinesses()]);
  return <CounterView initialQueue={queue} shopName={businesses.length === 1 ? businesses[0].name : "Counter"} />;
}
