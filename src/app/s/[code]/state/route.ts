import { NextResponse } from "next/server";
import { parseStampCode } from "@/lib/stamps";
import { loadGuestCard } from "@/lib/guestStamps";

/** GET /s/<code>/state: the web stamp card polls this while staff decide. */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = parseStampCode(decodeURIComponent((await params).code));
  const card = code ? await loadGuestCard(code).catch((e) => (console.error(e), undefined)) : null;
  if (card === undefined) return NextResponse.json({ error: "failed" }, { status: 500 });
  if (!card) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ card }, { headers: { "Cache-Control": "no-store" } });
}
