"use server";

import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveMerchantScope, scopeAllowsWrite } from "@/lib/actions/scope";
import { recordActAsChange } from "@/lib/actions/actAs";

const inputSchema = z.object({
  id: z.uuid(),
  action: z.enum(["grant", "decline", "undo"]),
  count: z.number().int().min(1).max(5).default(1),
});

const ERRORS: Record<string, string> = {
  not_found: "That request is gone.",
  already_decided: "Someone already answered that one.",
  timed_out: "That request timed out. Ask the customer to tap again.",
  inactive: "This stamp card is paused or has ended.",
  reward_unavailable: "That freebie was already used or has expired.",
  cannot_undo: "It's too late to undo that.",
};

export type CounterResult = { stamps: number; required: number; added: number; bonus: number; freebies: number };

/** Staff answer a customer waiting at the counter. `lost`: no final answer, so it can be tried again. */
export async function answerStampRequest(input: z.input<typeof inputSchema>): Promise<CounterResult | { error: string; lost?: boolean }> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { error: ERRORS.not_found };
  const scope = await resolveMerchantScope();
  if (!scope || scope.actor.role === "user") return { error: "Please sign in again." };
  if (!scopeAllowsWrite(scope)) return { error: "Read-only access." };

  const { data, error } = await createAdminClient().rpc("decide_stamp_request", {
    p_request_id: parsed.data.id,
    p_merchant_id: scope.merchantId,
    p_actor_id: scope.actor.id,
    p_action: parsed.data.action,
    p_count: parsed.data.count,
  });
  if (error) {
    console.error("decide_stamp_request failed", error.message);
    return { error: "Something went wrong. Please try again.", lost: true };
  }
  const r = data as { ok: true } & CounterResult | { ok: false; error: string };
  if (!r.ok) return { error: ERRORS[r.error] ?? "Something went wrong. Please try again." };

  await recordActAsChange(scope, {
    action: "answerStampRequest",
    entityType: "stamp_request",
    entityId: parsed.data.id,
    after: { action: parsed.data.action, count: parsed.data.count },
  });
  return { stamps: r.stamps, required: r.required, added: r.added, bonus: r.bonus, freebies: r.freebies };
}
