import type { Metadata } from "next";
import { parseStampCode } from "@/lib/stamps";
import { loadGuestCard } from "@/lib/guestStamps";
import { WebStampCard } from "./web-stamp-card";

// Where a printed stamp-card QR leads when it's scanned with the phone's
// camera. The card works right here, no app or account needed; the app is an
// extra. Scanned from inside the app, the same QR never opens this page.

export const metadata: Metadata = {
  title: "Your stamp card",
  robots: { index: false },
};

const APP_STORE_URL = process.env.NEXT_PUBLIC_APP_STORE_URL ?? null;

export default async function StampLandingPage({ params }: { params: Promise<{ code: string }> }) {
  const code = parseStampCode(decodeURIComponent((await params).code));
  const card = code ? await loadGuestCard(code) : null;

  if (!code || !card) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-3 px-6 py-10">
        <h1 className="text-4xl leading-tight font-bold text-balance">This QR isn&apos;t a stamp card</h1>
        <p className="text-lg text-zinc-300">Try scanning the TravelTomo QR at the counter again.</p>
      </main>
    );
  }
  return <WebStampCard code={code} initial={card} appStoreUrl={APP_STORE_URL} />;
}
