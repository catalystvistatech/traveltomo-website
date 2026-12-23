"use server";

// What a customer can do on the web stamp card (/s/<code>). Public: the
// caller is whoever holds the guest cookie, and can only touch their own card.

import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseStampCode, stampErrorMessage } from "@/lib/stamps";
import { currentGuest, loadGuestCard, rememberGuest, type GuestCard } from "@/lib/guestStamps";

type Result = { card: GuestCard } | { error: string };

const nameSchema = z.string().trim().min(1, "Type your first name.").max(40, "That name is too long.");
const FAILED = "Something went wrong. Please try again.";

const REQUEST_ERRORS: Record<string, string> = {
  app_only: "This shop's card works in the TravelTomo app only.",
  busy: "The counter is busy right now. Please try again in a minute.",
  expired: "This freebie has expired.",
  reward_unavailable: "This freebie was already used.",
};

async function openRequest(code: string, guestId: string, rewardId: string | null): Promise<Result> {
  const { data, error } = await createAdminClient().rpc("open_stamp_request", {
    p_qr_code: code,
    p_guest_id: guestId,
    p_reward_id: rewardId,
  });
  if (error) {
    console.error("open_stamp_request failed", error.message);
    return { error: FAILED };
  }
  const r = data as { ok: boolean; error?: string };
  if (!r.ok) return { error: REQUEST_ERRORS[r.error ?? ""] ?? stampErrorMessage(r.error ?? "failed") };
  const card = await loadGuestCard(code);
  return card ? { card } : { error: FAILED };
}

/** Checked before saving a new guest, so a flood of requests leaves no names behind. */
async function counterIsFull(code: string): Promise<boolean> {
  const { count } = await createAdminClient()
    .from("stamp_requests")
    .select("id, card:stamp_cards!inner ( qr_code_value )", { count: "exact", head: true })
    .eq("card.qr_code_value", code)
    .eq("status", "pending")
    .gt("created_at", new Date(Date.now() - 10 * 60_000).toISOString());
  return (count ?? 0) >= 20;
}

export async function askForStamp(rawCode: string, rawName: string): Promise<Result> {
  const code = parseStampCode(String(rawCode));
  if (!code) return { error: stampErrorMessage("not_found") };

  let guest = await currentGuest();
  if (!guest) {
    const name = nameSchema.safeParse(rawName);
    if (!name.success) return { error: name.error.issues[0].message };
    // Check the card first so junk codes don't create guests.
    const card = await loadGuestCard(code);
    if (!card) return { error: stampErrorMessage("not_found") };
    if (card.closed) return { error: stampErrorMessage("inactive") };
    if (card.appOnly) return { error: REQUEST_ERRORS.app_only };
    if (await counterIsFull(code)) return { error: REQUEST_ERRORS.busy };
    guest = await rememberGuest(name.data);
  } else {
    guest = await rememberGuest(guest.name); // renews the cookie
  }
  if (!guest) return { error: FAILED };
  return openRequest(code, guest.id, null);
}

export async function askForFreebie(rawCode: string, rewardId: string): Promise<Result> {
  const code = parseStampCode(String(rawCode));
  const guest = await currentGuest();
  if (!code || !guest || !z.uuid().safeParse(rewardId).success) return { error: REQUEST_ERRORS.reward_unavailable };
  return openRequest(code, guest.id, rewardId);
}

export async function cancelMyRequest(rawCode: string): Promise<Result> {
  const code = parseStampCode(String(rawCode));
  const guest = await currentGuest();
  if (!code || !guest) return { error: FAILED };
  const admin = createAdminClient();
  const { data: card } = await admin.from("stamp_cards").select("id").eq("qr_code_value", code).maybeSingle();
  if (!card) return { error: FAILED };
  await admin
    .from("stamp_requests")
    .update({ status: "cancelled", decided_at: new Date().toISOString() })
    .match({ card_id: card.id, guest_id: guest.id, status: "pending" });
  const fresh = await loadGuestCard(code);
  return fresh ? { card: fresh } : { error: FAILED };
}
