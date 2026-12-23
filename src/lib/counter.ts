// Server-only: the shop's queue of customers waiting for a stamp or freebie.

import { createAdminClient } from "@/lib/supabase/admin";

export type CounterRequest = {
  id: string;
  kind: "stamp" | "redeem";
  number: number;
  name: string;
  cardTitle: string;
  reward: string;
  stamps: number;
  required: number;
  maxStamps: number;
  /** Extra stamps this first visit brings (0 for returning customers). */
  bonus: number;
};

export async function loadCounterQueue(merchantId: string): Promise<CounterRequest[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("stamp_requests")
    .select(
      `id, kind, number, card_id, guest_id,
       guest:stamp_guests ( name ),
       reward:stamp_card_rewards!stamp_requests_reward_id_fkey ( reward_title ),
       card:stamp_cards!inner ( title, reward_title, stamps_required, max_stamps_per_visit, welcome_bonus, merchant_id )`
    )
    .eq("card.merchant_id", merchantId)
    .eq("status", "pending")
    .gt("created_at", new Date(Date.now() - 10 * 60_000).toISOString())
    .order("created_at")
    .limit(50);
  if (error) throw new Error(`loadCounterQueue: ${error.message}`);

  type Row = {
    id: string;
    kind: "stamp" | "redeem";
    number: number;
    card_id: string;
    guest_id: string;
    guest: { name: string };
    reward: { reward_title: string } | null;
    card: { title: string; reward_title: string; stamps_required: number; max_stamps_per_visit: number; welcome_bonus: number };
  };
  return Promise.all(
    (data as unknown as Row[]).map(async (r) => {
      const stampsOf = () =>
        admin
          .from("stamp_card_stamps")
          .select("id", { count: "exact", head: true })
          .match({ card_id: r.card_id, guest_id: r.guest_id });
      const [open, ever] = await Promise.all([stampsOf().is("reward_id", null), stampsOf()]);
      return {
        id: r.id,
        kind: r.kind,
        number: r.number,
        name: r.guest.name,
        cardTitle: r.card.title,
        reward: r.reward?.reward_title ?? r.card.reward_title,
        stamps: open.count ?? 0,
        required: r.card.stamps_required,
        maxStamps: r.card.max_stamps_per_visit,
        bonus: ever.count === 0 ? r.card.welcome_bonus : 0,
      };
    })
  );
}
