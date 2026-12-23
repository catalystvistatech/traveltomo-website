"use server";

// The shop owner's "Check visits" screen: one waiting visit at a time, oldest
// first. The answer itself is still saved by verifyCompletion() and
// rejectCompletion(), which also update the quest and notify the traveler.

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveMerchantScope, scopeAllowsWrite, type MerchantScope } from "@/lib/actions/scope";
import { rejectCompletion, verifyCompletion } from "@/lib/actions/completions";
import { STAMP_REWARD_PREFIX } from "@/lib/stamps";

export type VisitStatus = "pending" | "verified" | "rejected";

export type Visit = {
  id: string;
  status: VisitStatus;
  code: string | null;
  /** Null when the traveler has no name on their profile. */
  traveler: string | null;
  place: string;
  prize: string | null;
  photoUrl: string | null;
  hasLocation: boolean;
  visitedAt: string;
  answeredAt: string | null;
};

export type VisitAnswer = { answer: Exclude<VisitStatus, "pending"> } | { error: string };

const BIG_REWARD_PREFIX = "TT-BR-";
const TRY_AGAIN = "Something went wrong. Please try again.";
const SIGN_IN_AGAIN = "Please sign in again.";

const VISIT_COLUMNS =
  "id, verification_status, verification_code, completed_at, verified_at, gps_latitude, proof_url, user:profiles!challenge_completions_user_id_fkey ( display_name ), challenge:challenges!inner ( title, merchant_id, rewards ( title, discount_type, discount_value ) )";

type VisitRow = {
  id: string;
  verification_status: VisitStatus;
  verification_code: string | null;
  completed_at: string;
  verified_at: string | null;
  gps_latitude: number | null;
  proof_url: string | null;
  user: { display_name: string | null } | null;
  challenge: {
    title: string;
    rewards: { title: string; discount_type: string | null; discount_value: number | null }[] | null;
  };
};

/** Same rule as redeemCode.ts: staff see every shop unless acting as one. */
function shopFilter(scope: MerchantScope): string | null {
  const isStaff = scope.actor.role === "admin" || scope.actor.role === "superadmin";
  return isStaff && !scope.actingAs ? null : scope.merchantId;
}

/**
 * Visits the traveler really sent, limited to this shop. Uses the server's
 * client because a traveler's name is readable only by the traveler.
 */
function sentVisits(scope: MerchantScope) {
  const query = createAdminClient()
    .from("challenge_completions")
    .select(VISIT_COLUMNS, { count: "exact" })
    .not("completed_at", "is", null)
    .or("player_status.is.null,player_status.not.in.(skipped,expired)");
  const shop = shopFilter(scope);
  return shop ? query.eq("challenge.merchant_id", shop) : query;
}

function prizeText(reward: NonNullable<VisitRow["challenge"]["rewards"]>[number] | undefined): string | null {
  if (!reward) return null;
  const value = Number(reward.discount_value ?? 0);
  // Skip the amount when the title already says it, such as "10% off".
  if (!value || reward.title.includes(String(value))) return reward.title;
  if (reward.discount_type === "percentage") return `${reward.title} (${value}% off)`;
  if (reward.discount_type === "fixed") return `${reward.title} (₱${value} off)`;
  return reward.title;
}

function toVisit(raw: unknown): Visit {
  const row = raw as VisitRow;
  return {
    id: row.id,
    status: row.verification_status,
    code: row.verification_code,
    traveler: row.user?.display_name?.trim() || null,
    // Quests made here name their places "Visit <place>"; the screen already
    // says "Maria visited".
    place: row.challenge.title.replace(/^visit\s+(?=\S)/i, ""),
    prize: prizeText(row.challenge.rewards?.[0]),
    photoUrl: row.proof_url,
    hasLocation: row.gps_latitude != null,
    visitedAt: row.completed_at,
    answeredAt: row.verified_at,
  };
}

/**
 * Visits waiting for an answer, oldest first, with the full count. Throws when
 * the list cannot be read, so the page never says "no visits" by mistake.
 */
export async function listVisitsToCheck(): Promise<{ visits: Visit[]; total: number }> {
  const scope = await resolveMerchantScope();
  if (!scope) return { visits: [], total: 0 };
  const { data, count, error } = await sentVisits(scope)
    .eq("verification_status", "pending")
    .order("completed_at", { ascending: true })
    .limit(100);
  if (error) throw new Error(`listVisitsToCheck: ${error.message}`);
  const visits = (data ?? []).map(toVisit);
  return { visits, total: count ?? visits.length };
}

/** The last 10 visits that were approved or not approved. */
export async function listAnsweredVisits(): Promise<Visit[]> {
  const scope = await resolveMerchantScope();
  if (!scope) return [];
  const { data, error } = await sentVisits(scope)
    .neq("verification_status", "pending")
    .order("verified_at", { ascending: false, nullsFirst: false })
    .limit(10);
  if (error) throw new Error(`listAnsweredVisits: ${error.message}`);
  return (data ?? []).map(toVisit);
}

/**
 * The last 200 approved visits, for a customer whose app no longer shows a code.
 * Nothing records whether the prize of an approved visit was handed over.
 */
export async function listApprovedVisits(): Promise<{ visits: Visit[] } | { error: string }> {
  const scope = await resolveMerchantScope();
  if (!scope) return { error: SIGN_IN_AGAIN };
  const { data, error } = await sentVisits(scope)
    .eq("verification_status", "verified")
    .order("verified_at", { ascending: false, nullsFirst: false })
    .limit(200);
  if (error) {
    console.error("listApprovedVisits failed", error.message);
    return { error: TRY_AGAIN };
  }
  return { visits: (data ?? []).map(toVisit) };
}

/** Finds one visit by all or part of its code. */
export async function findVisitByCode(
  raw: string
): Promise<{ visit: Visit } | { giftCode: true } | { error: string }> {
  // Only letters, numbers and dashes, so the text is safe inside ilike().
  const code = raw.toUpperCase().replace(/[^A-Z0-9-]/g, "");
  if (code.length < 4) return { error: "Please type the code." };
  if (code.startsWith(STAMP_REWARD_PREFIX) || code.startsWith(BIG_REWARD_PREFIX)) return { giftCode: true };

  const scope = await resolveMerchantScope();
  if (!scope) return { error: SIGN_IN_AGAIN };
  const { data, error } = await sentVisits(scope)
    .ilike("verification_code", `%${code}%`)
    .order("completed_at", { ascending: true })
    .limit(20);
  if (error) {
    console.error("findVisitByCode failed", error.message);
    return { error: TRY_AGAIN };
  }
  const found = (data ?? []).map(toVisit);
  const visit = found.find((v) => v.code?.toUpperCase() === code) ?? found[0];
  if (!visit) return { error: "We did not find this code. Check the letters and numbers, then try again." };
  if (found.length > 1 && visit.code?.toUpperCase() !== code) {
    return { error: "More than one visit has this code. Please type the whole code." };
  }
  return { visit };
}

/**
 * Checks that the visit is this shop's and still waiting. Returns the answer it
 * already has when someone else, or a tap that lost its connection, was first.
 * Without this a "No" could undo a visit the cashier has just approved.
 */
async function readyToAnswer(id: string): Promise<VisitAnswer | null> {
  const scope = await resolveMerchantScope();
  if (!scope) return { error: SIGN_IN_AGAIN };
  if (!scopeAllowsWrite(scope)) return { error: "You can only look. You cannot change this." };
  const { data, error } = await sentVisits(scope).eq("id", id).maybeSingle();
  if (error) {
    console.error("readyToAnswer failed", error.message);
    return { error: TRY_AGAIN };
  }
  if (!data) return { error: "We cannot find this visit anymore. Please open this page again." };
  const { status } = toVisit(data);
  if (status === "pending") return null;
  // The page is out of date, so load its list again.
  revalidatePath("/admin", "layout");
  return { answer: status };
}

export async function approveVisit(id: string): Promise<VisitAnswer> {
  const stop = await readyToAnswer(id);
  if (stop) return stop;
  const result = await verifyCompletion(id);
  if ("error" in result && result.error) {
    console.error("approveVisit failed", result.error);
    return { error: TRY_AGAIN };
  }
  return { answer: "verified" };
}

/** `reason` is sent to the traveler. */
export async function refuseVisit(id: string, reason: string): Promise<VisitAnswer> {
  const text = reason.trim().slice(0, 300);
  if (!text) return { error: "Please choose a reason." };
  const stop = await readyToAnswer(id);
  if (stop) return stop;
  const result = await rejectCompletion(id, text);
  if ("error" in result && result.error) {
    console.error("refuseVisit failed", result.error);
    return { error: TRY_AGAIN };
  }
  return { answer: "rejected" };
}
