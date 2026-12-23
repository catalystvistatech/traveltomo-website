"use server";

// Merchant dashboard actions for stamp cards. Tenancy follows the rest of the
// dashboard: everything is scoped to resolveMerchantScope().merchantId (the
// merchant themself, or the merchant a superadmin is acting as).

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { resolveMerchantScope, scopeAllowsWrite } from "@/lib/actions/scope";
import { recordActAsChange } from "@/lib/actions/actAs";
import { newStaffPin, newStampQrValue } from "@/lib/stamps";

const SIGN_IN_AGAIN = "Please sign in again.";
const TRY_AGAIN = "Something went wrong. Please try again.";
const CARD_NOT_FOUND = "We did not find this stamp card.";

export type StampCardRow = {
  id: string;
  title: string;
  business_id: string;
  business_name: string;
  stamps_required: number;
  reward_title: string;
  stamp_method: "staff_pin" | "self_scan";
  /** 4-digit code staff type on the traveler's phone (staff_pin cards). */
  staff_pin: string | null;
  welcome_bonus: number;
  reward_valid_days: number | null;
  status: "active" | "paused" | "archived";
  ends_at: string | null;
  /** Past its last day (computed server-side). */
  ended: boolean;
  stats: { collectors: number; stampsThisWeek: number; freebiesEarned: number; freebiesGiven: number };
};

export async function listStampCards(): Promise<StampCardRow[]> {
  const scope = await resolveMerchantScope();
  if (!scope) return [];
  const supabase = await createClient();
  const { data: cards, error } = await supabase
    .from("stamp_cards")
    .select("id, title, business_id, stamps_required, reward_title, stamp_method, staff_pin, welcome_bonus, reward_valid_days, status, ends_at, business:businesses ( name )")
    .eq("merchant_id", scope.merchantId)
    .neq("status", "archived")
    .order("created_at", { ascending: false });
  // An empty list would tell an owner with cards that they have none.
  if (error) throw new Error(`listStampCards: ${error.message}`);
  if (!cards.length) return [];

  const ids = cards.map((c) => c.id);
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [{ data: stamps }, { data: rewards }] = await Promise.all([
    supabase.from("stamp_card_stamps").select("card_id, user_id, guest_id, stamped_at").in("card_id", ids).limit(10000),
    supabase.from("stamp_card_rewards").select("card_id, redeemed_at").in("card_id", ids).limit(10000),
  ]);

  return cards.map((c) => {
    const mine = (stamps ?? []).filter((s) => s.card_id === c.id);
    const won = (rewards ?? []).filter((r) => r.card_id === c.id);
    return {
      id: c.id as string,
      title: c.title as string,
      business_id: c.business_id as string,
      business_name: ((c.business as unknown as { name?: string } | null)?.name ?? "") as string,
      stamps_required: c.stamps_required as number,
      reward_title: c.reward_title as string,
      stamp_method: c.stamp_method as StampCardRow["stamp_method"],
      staff_pin: (c.staff_pin as string | null) ?? null,
      welcome_bonus: c.welcome_bonus as number,
      reward_valid_days: (c.reward_valid_days as number | null) ?? null,
      status: c.status as StampCardRow["status"],
      ends_at: (c.ends_at as string | null) ?? null,
      ended: c.ends_at != null && new Date(c.ends_at as string).getTime() <= Date.now(),
      stats: {
        collectors: new Set(mine.map((s) => s.user_id ?? s.guest_id)).size,
        stampsThisWeek: mine.filter((s) => s.stamped_at >= weekAgo).length,
        freebiesEarned: won.length,
        freebiesGiven: won.filter((r) => r.redeemed_at).length,
      },
    };
  });
}

const createSchema = z.object({
  /** Made in the browser, so sending the same card twice cannot make two. */
  id: z.uuid().optional(),
  businessId: z.string().uuid("Please choose your shop."),
  title: z.string().trim().min(3, "Please type a card name with 3 letters or more.").max(80, "The card name is too long."),
  stampsRequired: z.coerce.number().int().min(2, "Please choose 2 stamps or more.").max(20, "Please choose 20 stamps or fewer."),
  rewardTitle: z.string().trim().min(3, "Please type the free gift with 3 letters or more.").max(100, "The free gift text is too long."),
  endsAt: z.string().optional().nullable(),
  stampMethod: z.enum(["staff_pin", "self_scan"]).default("staff_pin"),
  welcomeBonus: z.coerce.number().int().min(0).max(3).default(1),
  rewardValidDays: z.coerce.number().int().min(1).max(365).nullable().default(30),
});

/** `needsPlace`: the shop has no place on the map yet. */
export async function createStampCard(
  input: z.input<typeof createSchema>
): Promise<{ success: true; id: string } | { error: string; needsPlace?: true }> {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Please check your answers." };
  const scope = await resolveMerchantScope();
  if (!scope) return { error: SIGN_IN_AGAIN };
  if (!scopeAllowsWrite(scope)) return { error: "Read-only access." };

  const supabase = await createClient();
  const { data: biz } = await supabase
    .from("businesses")
    .select("id, latitude, longitude")
    .eq("id", parsed.data.businessId)
    .eq("merchant_id", scope.merchantId)
    .maybeSingle();
  if (!biz) return { error: "This shop is not in your account." };
  if (biz.latitude == null || biz.longitude == null) {
    return { error: "Please show us where your shop is on the map first.", needsPlace: true };
  }

  const endsAt = parsed.data.endsAt ? new Date(`${parsed.data.endsAt}T23:59:59+08:00`).toISOString() : null;
  const answers = {
    business_id: biz.id,
    title: parsed.data.title,
    stamps_required: parsed.data.stampsRequired,
    reward_title: parsed.data.rewardTitle,
    ends_at: endsAt,
    stamp_method: parsed.data.stampMethod,
    welcome_bonus: parsed.data.welcomeBonus,
    reward_valid_days: parsed.data.rewardValidDays,
    // Staff confirm each stamp themselves; self-scan needs a delay so one
    // traveler can't stamp the whole card in one sitting.
    cooldown_hours: parsed.data.stampMethod === "self_scan" ? 12 : 0,
  };
  const { data, error } = await supabase
    .from("stamp_cards")
    .insert({
      ...(parsed.data.id ? { id: parsed.data.id } : {}),
      merchant_id: scope.merchantId,
      ...answers,
      qr_code_value: newStampQrValue(),
      staff_pin: parsed.data.stampMethod === "staff_pin" ? newStaffPin() : null,
    })
    .select("id")
    .single();
  if (error) {
    // The first try did save this card, but its answer was lost on the way.
    // The owner may have changed an answer since, so save the latest ones.
    if (error.code === "23505" && parsed.data.id) {
      const [{ data: saved }, { count: stamped }] = await Promise.all([
        supabase
          .from("stamp_cards")
          .select("id, staff_pin")
          .eq("id", parsed.data.id)
          .eq("merchant_id", scope.merchantId)
          .maybeSingle(),
        supabase
          .from("stamp_card_stamps")
          .select("id", { count: "exact", head: true })
          .eq("card_id", parsed.data.id),
      ]);
      if (saved && stamped) return { error: "This card is already on, and a customer has a stamp. See it in Stamp cards." };
      if (saved) {
        const { data: updated } = await supabase
          .from("stamp_cards")
          .update({
            ...answers,
            staff_pin: parsed.data.stampMethod === "staff_pin" ? (saved.staff_pin ?? newStaffPin()) : null,
          })
          .eq("id", parsed.data.id)
          .eq("merchant_id", scope.merchantId)
          .select("id")
          .maybeSingle();
        if (updated) {
          await recordActAsChange(scope, {
            action: "createStampCard",
            entityType: "stamp_card",
            entityId: updated.id,
            after: parsed.data,
          });
          revalidatePath("/admin/stamp-cards");
          return { success: true, id: updated.id as string };
        }
      }
    }
    console.error("createStampCard failed", error.message);
    return { error: TRY_AGAIN };
  }

  await recordActAsChange(scope, {
    action: "createStampCard",
    entityType: "stamp_card",
    entityId: data.id,
    after: parsed.data,
  });
  revalidatePath("/admin/stamp-cards");
  return { success: true, id: data.id as string };
}

export async function setStampCardStatus(
  id: string,
  status: "active" | "paused" | "archived"
): Promise<{ success: true } | { error: string }> {
  const scope = await resolveMerchantScope();
  if (!scope) return { error: SIGN_IN_AGAIN };
  if (!scopeAllowsWrite(scope)) return { error: "Read-only access." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stamp_cards")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("merchant_id", scope.merchantId)
    .select("id");
  if (error) {
    console.error("setStampCardStatus failed", error.message);
    return { error: TRY_AGAIN };
  }
  if (!data?.length) return { error: CARD_NOT_FOUND };
  await recordActAsChange(scope, { action: "setStampCardStatus", entityType: "stamp_card", entityId: id, after: { status } });
  revalidatePath("/admin/stamp-cards");
  return { success: true };
}

/** Makes a new 4-digit staff code (e.g. if a customer saw it). */
export async function rotateStampCardPin(id: string): Promise<{ success: true; pin: string } | { error: string }> {
  const scope = await resolveMerchantScope();
  if (!scope) return { error: SIGN_IN_AGAIN };
  if (!scopeAllowsWrite(scope)) return { error: "Read-only access." };
  const supabase = await createClient();
  const pin = newStaffPin();
  const { data, error } = await supabase
    .from("stamp_cards")
    .update({ staff_pin: pin, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("merchant_id", scope.merchantId)
    .eq("stamp_method", "staff_pin")
    .select("id");
  if (error) {
    console.error("rotateStampCardPin failed", error.message);
    return { error: TRY_AGAIN };
  }
  if (!data?.length) return { error: CARD_NOT_FOUND };
  await recordActAsChange(scope, { action: "rotateStampCardPin", entityType: "stamp_card", entityId: id });
  revalidatePath("/admin/stamp-cards");
  return { success: true, pin };
}
