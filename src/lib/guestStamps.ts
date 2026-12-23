// Stamp cards in the browser, for customers without the app.
//
// Server-only: reads the guest cookie and uses the service role. A guest is a
// first name plus a random secret kept in an httpOnly cookie; the database
// stores only its hash. All rules live in supabase/069_guest_stamp_requests.sql.

import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

const GUEST_COOKIE = "tt_guest";
/** Browsers cap cookies at 400 days; every request for a stamp renews it. */
const GUEST_COOKIE_DAYS = 400;
/** How long a request waits, and how long its answer stays on screen. */
const REQUEST_WINDOW_MS = 10 * 60_000;

export type GuestFreebie = { id: string; title: string; code: string; expiresAt: string | null };

export type GuestCard = {
  shop: string;
  title: string;
  required: number;
  reward: string;
  welcomeBonus: number;
  /** Days a freebie stays valid once earned; null = never expires. */
  rewardValidDays: number | null;
  /** Why it isn't collecting stamps right now, or null when it is. */
  closed: "Paused" | "Ended" | "Not started" | null;
  /** Self-scan cards need the app to prove the customer is at the shop. */
  appOnly: boolean;
  guestName: string | null;
  stamps: number;
  /** Has ever been stamped here, so the welcome bonus is used up. */
  returning: boolean;
  pending: { kind: "stamp" | "redeem"; number: number } | null;
  /** The latest answer from the counter, for a few minutes. */
  answer: { kind: "stamp" | "redeem"; granted: boolean; added: number; bonus: number } | null;
  freebies: GuestFreebie[];
};

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function currentGuest(): Promise<{ id: string; name: string } | null> {
  const token = (await cookies()).get(GUEST_COOKIE)?.value;
  if (!token) return null;
  const { data, error } = await createAdminClient()
    .from("stamp_guests")
    .select("id, name")
    .eq("token_hash", hash(token))
    .maybeSingle();
  // Never treat a failed lookup as "new customer": that would lose their card.
  if (error) throw new Error(`currentGuest: ${error.message}`);
  return data;
}

/** Call from a server action only (it sets the cookie). */
export async function rememberGuest(name: string): Promise<{ id: string; name: string } | null> {
  const jar = await cookies();
  const admin = createAdminClient();
  let guest = await currentGuest();
  let token = jar.get(GUEST_COOKIE)?.value;

  if (guest) {
    await admin.from("stamp_guests").update({ last_seen_at: new Date().toISOString() }).eq("id", guest.id);
  } else {
    token = randomBytes(32).toString("hex");
    const { data, error } = await admin
      .from("stamp_guests")
      .insert({ name, token_hash: hash(token) })
      .select("id, name")
      .single();
    if (error) {
      console.error("rememberGuest failed", error.message);
      return null;
    }
    guest = data;
  }

  jar.set(GUEST_COOKIE, token!, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: GUEST_COOKIE_DAYS * 86_400,
    path: "/",
  });
  return guest;
}

/** Everything the web card shows, or null when the code isn't a stamp card. */
export async function loadGuestCard(code: string): Promise<GuestCard | null> {
  const admin = createAdminClient();
  const [{ data: card, error }, guest] = await Promise.all([
    admin
      .from("stamp_cards")
      .select(
        "id, title, stamps_required, reward_title, welcome_bonus, reward_valid_days, stamp_method, status, starts_at, ends_at, business:businesses ( name )"
      )
      .eq("qr_code_value", code)
      .maybeSingle(),
    currentGuest(),
  ]);
  if (error) throw new Error(`loadGuestCard: ${error.message}`);
  if (!card) return null;

  const now = Date.now();
  const base: GuestCard = {
    shop: (card.business as unknown as { name?: string } | null)?.name ?? "TravelTomo",
    title: card.title,
    required: card.stamps_required,
    reward: card.reward_title,
    welcomeBonus: card.welcome_bonus,
    rewardValidDays: card.reward_valid_days,
    closed:
      card.status === "archived" || (card.ends_at != null && new Date(card.ends_at).getTime() <= now)
        ? "Ended"
        : card.status !== "active"
          ? "Paused"
          : card.starts_at != null && new Date(card.starts_at).getTime() > now
            ? "Not started"
            : null,
    appOnly: card.stamp_method !== "staff_pin",
    guestName: guest?.name ?? null,
    stamps: 0,
    returning: false,
    pending: null,
    answer: null,
    freebies: [],
  };
  if (!guest) return base;

  const mine = { card_id: card.id, guest_id: guest.id };
  const since = new Date(now - REQUEST_WINDOW_MS).toISOString();
  const [open, ever, rewards, request] = await Promise.all([
    admin.from("stamp_card_stamps").select("id", { count: "exact", head: true }).match(mine).is("reward_id", null),
    admin.from("stamp_card_stamps").select("id", { count: "exact", head: true }).match(mine),
    admin
      .from("stamp_card_rewards")
      .select("id, reward_title, claim_code, expires_at")
      .match(mine)
      .is("redeemed_at", null)
      .or(`expires_at.is.null,expires_at.gt.${new Date(now).toISOString()}`)
      .order("earned_at"),
    admin
      .from("stamp_requests")
      .select("kind, number, status, added, bonus")
      .match(mine)
      .neq("status", "cancelled")
      .or(`and(status.eq.pending,created_at.gt.${since}),decided_at.gt.${since}`)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const failed = open.error ?? ever.error ?? rewards.error ?? request.error;
  if (failed) throw new Error(`loadGuestCard: ${failed.message}`);

  const latest = request.data;
  return {
    ...base,
    stamps: open.count ?? 0,
    returning: (ever.count ?? 0) > 0,
    pending: latest?.status === "pending" ? { kind: latest.kind, number: latest.number } : null,
    answer:
      latest && latest.status !== "pending"
        ? { kind: latest.kind, granted: latest.status === "granted", added: latest.added, bonus: latest.bonus }
        : null,
    freebies: (rewards.data ?? []).map((r) => ({
      id: r.id,
      title: r.reward_title,
      code: r.claim_code,
      expiresAt: r.expires_at,
    })),
  };
}
