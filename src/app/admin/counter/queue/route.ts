import { NextResponse } from "next/server";
import { resolveMerchantScope } from "@/lib/actions/scope";
import { loadCounterQueue } from "@/lib/counter";

/** GET /admin/counter/queue: the counter screen polls this. */
export async function GET() {
  const scope = await resolveMerchantScope();
  if (!scope || scope.actor.role === "user") {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  try {
    return NextResponse.json(
      { queue: await loadCounterQueue(scope.merchantId) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
