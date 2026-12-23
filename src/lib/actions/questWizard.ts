"use server";

// Quest wizard: create a publishable quest from four answers — a small prize,
// a big prize, 6 nearby places and how long it runs — instead of ~60 form
// fields.
//
// Everything that writes goes through the existing actions
// (createTravelChallenge, addChildChallenge, submitTravelChallengeForReview),
// so ownership checks, act-as scoping and audit logging apply unchanged. This
// module only picks sensible defaults and fills them in.

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { resolveMerchantScope, scopeAllowsWrite, type MerchantScope } from "@/lib/actions/scope";
import { effectiveServiceRadius } from "@/lib/constants/service-radius";
import { manilaToday } from "@/lib/quest-dates";
import { establishmentTypeFromCategory } from "@/lib/establishment";
import { freshPhotoUrl } from "@/lib/google/photo-url";
import { TRAVEL_CHALLENGE_STOP_COUNT } from "@/lib/validations/marketplace";
import {
  addChildChallenge,
  createTravelChallenge,
  submitTravelChallengeForReview,
} from "@/lib/actions/travelChallenges";

export type WizardPlace = {
  id: string;
  name: string;
  category: string | null;
  imageUrl: string | null;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  isOwnBusiness: boolean;
};

/**
 * Places that would make a poor quest stop: sending travelers on a photo
 * hunt to a clinic, school or someone's apartment block is inappropriate,
 * so these never appear in the picker.
 */
const UNSUITABLE_CATEGORY =
  /clinic|hospital|medical|pharmacy|dentist|school|university|college|government|office|apartment|housing|condominium|guest room|finance|bank|atm|association|organization|business center|transportation|embassy|police|funeral|cemetery/i;

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(a));
}

type LoadedBusiness = {
  id: string;
  merchant_id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  service_radius_meters: number | null;
};

/**
 * Loads a business the caller may build quests for. Mirrors
 * createTravelChallenge: the business must belong to the current merchant
 * scope (the merchant themself, or the merchant a superadmin is acting as).
 * Verification is left to createTravelChallenge, which owns the superadmin
 * bypass for it.
 */
async function loadBusinessForCaller(
  businessId: string
): Promise<{ business: LoadedBusiness; scope: MerchantScope } | { error: string }> {
  const scope = await resolveMerchantScope();
  if (!scope) return { error: "Please sign in again." };

  const supabase = await createClient();
  const { data: business } = await supabase
    .from("businesses")
    .select("id, merchant_id, name, latitude, longitude, service_radius_meters")
    .eq("id", businessId)
    .eq("merchant_id", scope.merchantId)
    .maybeSingle();
  if (!business) return { error: "This shop is not on your account." };
  if (business.latitude == null || business.longitude == null) {
    return { error: "We do not know where this shop is. Please set its place on the map in My shop." };
  }
  return { business: business as LoadedBusiness, scope };
}

const PLACE_COLUMNS = "id, name, category, image_url, latitude, longitude, business_id";
const PLACES_ERROR = "We could not load the places. Please try again.";

type PlaceRow = {
  id: string;
  name: string;
  category: string | null;
  image_url: string | null;
  latitude: number | null;
  longitude: number | null;
  business_id: string | null;
};

/** The rules every quest place must pass. Returns null for a place that fails. */
function toWizardPlace(p: PlaceRow, business: LoadedBusiness): WizardPlace | null {
  if (p.latitude == null || p.longitude == null) return null;
  if (UNSUITABLE_CATEGORY.test(p.category ?? "")) return null;
  const distanceMeters = haversineMeters(
    business.latitude as number,
    business.longitude as number,
    p.latitude,
    p.longitude
  );
  if (distanceMeters > effectiveServiceRadius(business.service_radius_meters)) return null;
  return {
    id: p.id,
    name: p.name,
    category: p.category ?? null,
    imageUrl: freshPhotoUrl(p.image_url),
    latitude: p.latitude,
    longitude: p.longitude,
    distanceMeters: Math.round(distanceMeters),
    isOwnBusiness: p.business_id === business.id,
  };
}

async function placesAround(
  business: LoadedBusiness,
  search: string
): Promise<WizardPlace[] | { error: string }> {
  const lat = business.latitude as number;
  const lng = business.longitude as number;
  const radius = effectiveServiceRadius(business.service_radius_meters);

  // Bounding box first (cheap, indexable), exact distance in JS after.
  const dLat = radius / 111_320;
  const dLng = radius / (111_320 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));

  const supabase = await createClient();
  const nearby = supabase
    .from("places")
    .select(PLACE_COLUMNS)
    .eq("is_active", true)
    .gte("latitude", lat - dLat)
    .lte("latitude", lat + dLat)
    .gte("longitude", lng - dLng)
    .lte("longitude", lng + dLng)
    .limit(400);
  if (search) nearby.ilike("name", `%${search.replace(/[\\%_]/g, "\\$&")}%`);

  // The merchant's own place is asked for by itself: in a busy city the
  // 400-row limit above could leave it out.
  const [near, own] = await Promise.all([
    nearby,
    search
      ? null
      : supabase
          .from("places")
          .select(PLACE_COLUMNS)
          .eq("is_active", true)
          .eq("business_id", business.id)
          .limit(1),
  ]);
  if (near.error || own?.error) return { error: PLACES_ERROR };

  const rows = new Map(
    [...((own?.data ?? []) as PlaceRow[]), ...((near.data ?? []) as PlaceRow[])].map((p) => [p.id, p])
  );
  return [...rows.values()]
    .map((p) => toWizardPlace(p, business))
    .filter((p): p is WizardPlace => p !== null)
    .sort((a, b) => {
      // The merchant's own venue first, then places with photos (they make
      // far better cards in the app), then nearest.
      if (a.isOwnBusiness !== b.isOwnBusiness) return a.isOwnBusiness ? -1 : 1;
      if (!!a.imageUrl !== !!b.imageUrl) return a.imageUrl ? -1 : 1;
      return a.distanceMeters - b.distanceMeters;
    });
}

/**
 * Nearby places the merchant can tap to use as quest stops. With `search`,
 * only the ones whose name contains it.
 */
export async function listWizardPlaces(
  businessId: string,
  search?: string
): Promise<{ places: WizardPlace[] } | { error: string }> {
  const loaded = await loadBusinessForCaller(businessId);
  if ("error" in loaded) return loaded;
  const places = await placesAround(loaded.business, String(search ?? "").trim().slice(0, 100));
  if ("error" in places) return places;
  return { places: places.slice(0, 60) };
}

/**
 * Loads the picked places by id and applies the same rules as the list. The
 * list itself is capped, so checking against it could refuse a good pick.
 */
async function loadPickedPlaces(
  business: LoadedBusiness,
  placeIds: string[]
): Promise<Map<string, WizardPlace> | { error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("places")
    .select(PLACE_COLUMNS)
    .eq("is_active", true)
    .in("id", placeIds);
  if (error) return { error: PLACES_ERROR };
  const allowed = new Map<string, WizardPlace>();
  for (const row of (data ?? []) as PlaceRow[]) {
    const place = toWizardPlace(row, business);
    if (place) allowed.set(place.id, place);
  }
  return allowed;
}

const rewardSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Please type the prize. Use at least 3 letters.")
    .max(100, "This prize is too long. Please use fewer words."),
  /** Left out by the wizard: read from the title instead, see parsePrize(). */
  type: z.enum(["freebie", "percentage", "fixed"]).optional(),
  value: z.coerce.number().min(0).optional(),
});

/**
 * Finds the discount in a typed prize, so "10% off" is saved as 10 percent and
 * not as a free item. Anything unclear stays a free item; its title is shown
 * to the cashier either way.
 */
function parsePrize(title: string): { type: "freebie" | "percentage" | "fixed"; value?: number } {
  const percent = /^(\d{1,3}(?:\.\d{1,2})?)\s*(?:%|percent)\s*(?:off|discount)\b/i.exec(title);
  if (percent) {
    const value = Number(percent[1]);
    if (value > 0 && value <= 100) return { type: "percentage", value };
  }
  const pesos =
    /^(?:₱|php|p)\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(?:off|discount)\b/i.exec(title) ??
    /^(\d[\d,]*(?:\.\d{1,2})?)\s*(?:pesos?|php)\s*(?:off|discount)\b/i.exec(title);
  if (pesos) {
    const value = Number(pesos[1].replaceAll(",", ""));
    if (value > 0) return { type: "fixed", value };
  }
  return { type: "freebie" };
}

function toReward({ title, type, value }: z.output<typeof rewardSchema>) {
  const reward = type ? { type, value } : parsePrize(title);
  return { title, type: reward.type, value: reward.type === "freebie" ? undefined : reward.value };
}

const wizardSchema = z.object({
  businessId: z.string().uuid("Please choose your shop."),
  title: z
    .string()
    .trim()
    .min(3, "Please type a quest name. Use at least 3 letters.")
    .max(120, "This quest name is too long. Please use fewer words."),
  stopReward: rewardSchema,
  bigReward: rewardSchema,
  /** Cover photo for the app's quest card (a picked place's photo or an upload). */
  coverUrl: z.string().url("Please choose another photo.").max(2000, "Please choose another photo.").optional(),
  /** How long the quest runs, counted from today in the Philippines. */
  durationDays: z
    .union([z.literal(14), z.literal(30), z.literal(90)], "Please choose how long it will run.")
    .default(30),
  placeIds: z
    .array(z.string().uuid())
    .length(TRAVEL_CHALLENGE_STOP_COUNT, `Please choose ${TRAVEL_CHALLENGE_STOP_COUNT} places.`)
    .refine((ids) => new Set(ids).size === ids.length, "Please choose each place only once."),
  /**
   * Made in the browser and kept between tries. If the connection was lost, the
   * quest may have been saved, and a second live quest would double the prizes.
   */
  id: z.string().uuid().optional(),
});

export type WizardInput = z.input<typeof wizardSchema>;

export type WizardField = keyof WizardInput;

type WizardResult =
  | {
      success: true;
      id: string;
      endsOn: string;
      /** An earlier try was saved, and the answers were changed after it. */
      firstAnswers?: true;
    }
  | {
      error: string;
      /** Set when a draft was saved and can be finished in the editor. */
      id?: string;
      /** The answer to fix, when the error is about one. */
      field?: WizardField;
      /** Picked places that can no longer be used. */
      badPlaceIds?: string[];
    };

/** The first try can still be adding places when the owner taps again. */
const STILL_SAVING = "We are still saving your quest. Please wait one minute, then try again.";

function placeTitle(place: WizardPlace) {
  return `Visit ${place.name}`.slice(0, 120);
}

/**
 * The quest an earlier try saved under this id, when its answer never reached
 * the browser. Says so when the saved quest is not what the owner asks for now.
 */
async function findEarlierTry(
  id: string,
  merchantId: string,
  business: LoadedBusiness,
  wanted: z.output<typeof wizardSchema>
): Promise<WizardResult | "in-trash" | null> {
  const supabase = await createClient();
  const { data: quest, error } = await supabase
    .from("travel_challenges")
    .select(
      "id, status, created_at, business_id, title, cover_url, date_range_start, date_range_end, big_reward_title, challenges(title, latitude, longitude, rewards(title))"
    )
    .eq("id", id)
    .eq("merchant_id", merchantId)
    .maybeSingle();
  if (error) return { error: "Something went wrong. Please try again." };
  if (!quest) return null;
  if (quest.status === "deleted") return "in-trash";

  const picked = await loadPickedPlaces(business, wanted.placeIds);
  if ("error" in picked) return picked;
  const places = [...picked.values()];
  const stops = quest.challenges as {
    title: string;
    latitude: number;
    longitude: number;
    rewards: { title: string }[];
  }[];
  const days = (Date.parse(quest.date_range_end) - Date.parse(quest.date_range_start)) / 86_400_000;
  const sameAnswers =
    quest.business_id === wanted.businessId &&
    quest.title === wanted.title &&
    quest.big_reward_title === wanted.bigReward.title &&
    (quest.cover_url ?? "") === (wanted.coverUrl ?? "") &&
    days === wanted.durationDays &&
    stops.every(
      (stop) =>
        // An unfinished place may have no prize yet.
        stop.rewards.every((reward) => reward.title === wanted.stopReward.title) &&
        places.some(
          (place) =>
            placeTitle(place) === stop.title &&
            place.latitude === stop.latitude &&
            place.longitude === stop.longitude
        )
    );

  if (quest.status === "live") {
    return {
      success: true,
      id,
      endsOn: (quest.date_range_end as string | null) ?? "",
      ...(sameAnswers ? {} : { firstAnswers: true as const }),
    };
  }
  if (quest.status === "draft" && Date.now() - Date.parse(quest.created_at) < 60_000) {
    return { error: STILL_SAVING };
  }
  return {
    error: `The connection was lost before we could finish.${
      sameAnswers ? "" : " This quest was saved with your first answers."
    }`,
    id,
  };
}

function firstError(err: unknown): string {
  if (typeof err === "string") return err;
  if (err && typeof err === "object") {
    for (const v of Object.values(err as Record<string, unknown>)) {
      if (Array.isArray(v) && v.length) return String(v[0]);
      if (typeof v === "string") return v;
    }
  }
  return "Something went wrong. Please try again.";
}

/**
 * Creates and publishes a quest from the wizard's answers.
 *
 * On a partial failure the quest is left as a DRAFT with the stops that did
 * get created, and its id is returned so the merchant can finish in the
 * regular editor — nothing is half-published.
 */
export async function createQuestWithWizard(
  input: WizardInput
): Promise<WizardResult> {
  const parsed = wizardSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      error: issue?.message ?? "Please check your answers.",
      field: issue?.path[0] as WizardField | undefined,
    };
  }
  const { businessId, title, placeIds, coverUrl, durationDays } = parsed.data;
  const stopReward = toReward(parsed.data.stopReward);
  const bigReward = toReward(parsed.data.bigReward);

  const loaded = await loadBusinessForCaller(businessId);
  if ("error" in loaded) return loaded;
  if (!scopeAllowsWrite(loaded.scope)) {
    return { error: "You can only look at this shop, so you cannot make a quest for it." };
  }

  let newId = parsed.data.id;
  if (newId) {
    const earlier = await findEarlierTry(newId, loaded.scope.merchantId, loaded.business, parsed.data);
    if (earlier === "in-trash") newId = undefined;
    else if (earlier) return earlier;
  }

  // Never trust client-sent places: load them again here and require every
  // pick to still be an allowed place inside this business's area.
  const allowed = await loadPickedPlaces(loaded.business, placeIds);
  if ("error" in allowed) return allowed;
  const badPlaceIds = placeIds.filter((id) => !allowed.has(id));
  if (badPlaceIds.length > 0) {
    return {
      error: "One of your places cannot be used anymore. Please choose another one.",
      field: "placeIds",
      badPlaceIds,
    };
  }
  const places = placeIds.map((id) => allowed.get(id) as WizardPlace);

  // Philippine dates: in UTC, a quest made before 8 AM would end a day early.
  const endsOn = manilaToday(new Date(Date.now() + durationDays * 86_400_000));
  const quest = {
    title,
    business_id: businessId,
    description: `Visit ${TRAVEL_CHALLENGE_STOP_COUNT} places around ${loaded.business.name} and earn rewards along the way.`,
    completion_mode: "all",
    cover_url: coverUrl ?? "",
    date_range_start: manilaToday(),
    date_range_end: endsOn,
    big_reward_source: "custom",
    big_reward_title: bigReward.title,
    big_reward_description: `Finish every stop, then show your code at ${loaded.business.name} to claim.`,
    big_reward_discount_type: bigReward.type,
    big_reward_discount_value: bigReward.value,
  };
  const created = await createTravelChallenge(quest, newId);
  if ("error" in created) return { error: firstError(created.error) };
  if (created.alreadySaved) return { error: STILL_SAVING };
  const questId = created.id;

  for (const place of places) {
    const r = await addChildChallenge(questId, {
      title: placeTitle(place),
      // The quest page looks for this sentence: see place-words.ts there.
      description: `Snap a photo at ${place.name} to prove you were there.`.slice(0, 500),
      type: "photo",
      verification_type: "photo_upload",
      establishment_type: establishmentTypeFromCategory(place.category),
      xp_reward: 50,
      radius_meters: 100,
      latitude: place.latitude,
      longitude: place.longitude,
      reward_title: stopReward.title,
      // Stops are often other nearby places, but only the quest owner can
      // verify codes, so every reward is claimed at the owner's business.
      reward_description: `Show your code at ${loaded.business.name} to claim.`,
      reward_discount_type: stopReward.type,
      reward_discount_value: stopReward.value,
    });
    if ("error" in r) {
      return {
        error: `We could not add "${place.name}". ${firstError(r.error)}`,
        id: questId,
      };
    }
  }

  const published = await submitTravelChallengeForReview(questId);
  if ("error" in published) {
    return {
      error: `We added all ${TRAVEL_CHALLENGE_STOP_COUNT} places, but could not start the quest. ${firstError(published.error)}`,
      id: questId,
    };
  }

  return { success: true, id: questId, endsOn };
}
