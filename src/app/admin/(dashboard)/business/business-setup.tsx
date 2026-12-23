"use client";

// "Add my shop": one short question on each screen. Everything else is sent
// with a safe default and can be changed under More options or later.

import { useState } from "react";
import { Input } from "@/components/ui/input";
import {
  BigChoice,
  DoneScreen,
  Field,
  MoreOptions,
  PleaseWait,
  PrimaryLink,
  SecondaryButton,
  StepScreen,
  maybeSaved,
  tryAction,
  useDraft,
  useSteps,
} from "@/components/dashboard/merchant-ui";
import { BusinessLocationPicker, type PlacePrediction } from "@/components/business-location-picker";
import { getBusinesses, upsertBusiness } from "@/lib/actions/business";
import { DEFAULT_SERVICE_RADIUS_M } from "@/lib/constants/service-radius";
import { establishmentTypeFromCategory } from "@/lib/establishment";
import {
  DEFAULT_HOURS,
  ESTABLISHMENT_LABELS,
  ESTABLISHMENT_TYPES,
  type EstablishmentType,
} from "@/lib/validations/marketplace";
import {
  checkShop,
  DistanceChoice,
  fullAddress,
  hoursLines,
  HoursChoice,
  hoursProblem,
  OptionalFields,
  readShopError,
  toShop,
  useFirstError,
  type HoursPreset,
  type ShopAnswers,
  type ShopErrors,
} from "./business-form";

type Step = "name" | "address" | "pin" | "type" | "hours" | "check";

type Draft = {
  /** What the owner typed in the search box. */
  search: string;
  /** Picked from Google, or typed because it is not in the list. */
  source: "google" | "typed" | null;
  /** Also ask for the address of a Google shop. */
  askAddress: boolean;
  /** Google, a tap on the map, or the phone gave a real place. */
  placed: boolean;
  /** The owner said the pin is right. */
  pinChecked: boolean;
  /** The owner chose the type, so Google must not change it. */
  typeChosen: boolean;
  hoursChoice: HoursPreset | null;
  /** The connection was lost while sending, so the shop may exist already. */
  maybeSent: boolean;
  shop: ShopAnswers;
};

/** Only where the map opens. Never saved unless the owner puts the pin there. */
const MAP_START = { latitude: 15.143, longitude: 120.586 };
const NO_PLACE = { address: "", city: "Angeles City", google_place_id: "", ...MAP_START };

const NEW_SHOP: Draft = {
  search: "",
  source: null,
  askAddress: false,
  placed: false,
  pinChecked: false,
  typeChosen: false,
  hoursChoice: null,
  maybeSent: false,
  shop: {
    name: "",
    description: "",
    establishment_type: null,
    service_radius_meters: DEFAULT_SERVICE_RADIUS_M,
    timezone: "Asia/Manila",
    contact_email: "",
    contact_phone: "",
    website: "",
    hours: DEFAULT_HOURS,
    ...NO_PLACE,
  },
};

const TYPE_HELP: Partial<Record<EstablishmentType, string>> = {
  adventure: "Parks, tours and activities",
  animal_themed: "Pet cafe, zoo or farm",
};

const INPUT = "h-auto min-h-14 border-zinc-500 bg-zinc-900 px-4 text-lg text-white";

/** Which question fixes each field. Other fields are on the last screen. */
const STEP_OF: Partial<Record<keyof ShopErrors, Step>> = {
  name: "name",
  address: "address",
  city: "address",
  latitude: "pin",
  longitude: "pin",
  google_place_id: "pin",
  establishment_type: "type",
  hours: "hours",
};

export function BusinessSetup({
  backHref = "/admin",
  needsReview,
}: {
  /** Where Back goes on the first question. */
  backHref?: string;
  /** False for superadmins, whose shops are approved at once. */
  needsReview: boolean;
}) {
  const { draft, update, clear, ready } = useDraft<Draft>("shop", NEW_SHOP, { per: "account" });
  const done = useDraft("shop-done", { sent: false }, { per: "account" });
  const { shop } = draft;

  const [problem, setProblem] = useState<{ step: Step; text?: string; fields: ShopErrors } | null>(null);
  const [sending, setSending] = useState(false);

  const askAddress = draft.source === "typed" || draft.askAddress;
  const order: Step[] = askAddress
    ? ["name", "address", "pin", "type", "hours", "check"]
    : ["name", "pin", "type", "hours", "check"];
  const invalid = checkShop(shop);

  const steps = useSteps<Step>(order, {
    isAnswered: (step) => {
      switch (step) {
        case "name":
          return draft.source !== null && !invalid.name;
        case "address":
          return !invalid.address && !invalid.city;
        case "pin":
          return draft.placed && draft.pinChecked && !invalid.latitude;
        case "type":
          return shop.establishment_type !== null;
        case "hours":
          return draft.hoursChoice !== null && !invalid.hours;
        case "check":
          return true;
      }
    },
  });
  const { step } = steps;

  const shown = problem?.step === step ? problem : null;
  const errors = shown?.fields ?? NO_ERRORS;
  const fieldsRef = useFirstError(errors, step);

  if (!ready || !done.ready) return <PleaseWait />;

  if (steps.finished && done.draft.sent) {
    return needsReview ? (
      <DoneScreen
        title="We got your shop."
        message="We will check it. You do not need to do anything now. Come back to Home to see the answer. After that, you can make a stamp card."
      >
        <PrimaryLink href="/admin">Go to Home</PrimaryLink>
      </DoneScreen>
    ) : (
      <DoneScreen title="Your shop is added." message="You can make a stamp card now.">
        <PrimaryLink href="/admin">Go to Home</PrimaryLink>
      </DoneScreen>
    );
  }

  function setShop(patch: Partial<ShopAnswers>, rest: Partial<Omit<Draft, "shop">> = {}) {
    setProblem(null);
    update((d) => ({ ...rest, shop: { ...d.shop, ...patch } }));
  }

  function say(text: string) {
    setProblem({ step, text, fields: {} });
  }

  function next() {
    setProblem(null);
    steps.next();
  }

  /** Forgets a Google shop, so its address and pin are not kept by mistake. */
  function unpick(search: string) {
    setProblem(null);
    update((d) =>
      d.source === "google"
        ? {
            search,
            source: null,
            askAddress: false,
            placed: false,
            pinChecked: false,
            shop: {
              ...d.shop,
              ...NO_PLACE,
              name: "",
              establishment_type: d.typeChosen ? d.shop.establishment_type : null,
            },
          }
        : { search, source: null }
    );
  }

  function pick(place: PlacePrediction) {
    const address = (place.address ?? "").trim().slice(0, 200);
    const city = (place.city ?? "").trim().slice(0, 100);
    const guess = establishmentTypeFromCategory(place.category);
    setProblem(null);
    update((d) => ({
      source: "google",
      // Google does not always know the address or the city.
      askAddress: address.length < 5 || city.length < 2,
      placed: true,
      pinChecked: false,
      shop: {
        ...d.shop,
        name: place.name.trim().slice(0, 100),
        address,
        city,
        latitude: place.lat,
        longitude: place.lng,
        google_place_id: place.placeId,
        // "other" only means Google's word is not one of ours, so ask.
        establishment_type: d.typeChosen
          ? d.shop.establishment_type
          : guess === "other"
            ? null
            : guess,
      },
    }));
  }

  function notInList() {
    const name = draft.search.trim();
    if (name.length < 2) {
      say("Please type the name of your shop first.");
      return;
    }
    setShop({ name }, { source: "typed" });
    steps.goTo("address");
  }

  function show(fields: ShopErrors) {
    const names = Object.keys(fields) as (keyof ShopErrors)[];
    const target = names.map((f) => STEP_OF[f]).find(Boolean) ?? "check";
    // The address question has a sentence beside each field; the others have
    // one answer, so the sentence goes under the question.
    const text =
      target === "address" || target === "check"
        ? undefined
        : fields[names.find((f) => STEP_OF[f] === target)!];
    setProblem({ step: target, text, fields });
    if (target === "address") update({ askAddress: true });
    if (target !== "check") steps.change(target);
  }

  function finish() {
    done.update({ sent: true });
    steps.finish();
    clear();
  }

  async function send() {
    if (sending) return;
    setProblem(null);
    if (Object.keys(invalid).length > 0) {
      show(invalid);
      return;
    }
    setSending(true);
    const newShop = toShop(shop);

    if (draft.maybeSent) {
      // Sending again could add the same shop twice.
      const saved = await tryAction(() => getBusinesses());
      if (!Array.isArray(saved)) {
        setSending(false);
        say(saved.error);
        return;
      }
      if (saved.some((b) => b.name === newShop.name && b.address === newShop.address)) {
        setSending(false);
        finish();
        return;
      }
    }

    const result = await tryAction(() => upsertBusiness(newShop, undefined, { submitForReview: true }));
    setSending(false);
    if ("error" in result) {
      const { fields, general } = readShopError(result.error);
      if (general) {
        if (maybeSaved(result.error)) update({ maybeSent: true });
        say(general);
      } else {
        show(fields);
      }
      return;
    }
    finish();
  }

  switch (step) {
    case "name":
      return (
        <StepScreen
          {...steps.screen}
          backHref={backHref}
          question="What is your shop called?"
          help="Type the name, then tap your shop in the list."
          error={shown?.text}
          onNext={() => {
            if (draft.source === "google") {
              if (invalid.name) say(invalid.name);
              else next();
            } else if (draft.source === "typed") {
              next();
            } else if (draft.search.trim().length < 2) {
              say("Please type the name of your shop.");
            } else {
              say("Please tap your shop in the list. If you do not see it, tap “My shop is not in the list”.");
            }
          }}
        >
          <BusinessLocationPicker
            mode="search"
            text={draft.search}
            onTextChange={unpick}
            chosen={draft.source === "google" ? { name: shop.name, address: shop.address } : null}
            onPick={pick}
            onUnpick={() => unpick(draft.search)}
            notFoundHelp="Check the spelling, or tap “My shop is not in the list”."
            biasLat={MAP_START.latitude}
            biasLng={MAP_START.longitude}
          />
          {draft.source === "google" ? (
            <MoreOptions title="Change the name that travelers see">
              <Field label="Shop name">
                {(field) => (
                  <Input
                    {...field}
                    value={shop.name}
                    onChange={(e) => setShop({ name: e.target.value })}
                    maxLength={100}
                    className={INPUT}
                  />
                )}
              </Field>
            </MoreOptions>
          ) : (
            <SecondaryButton onClick={notInList}>My shop is not in the list</SecondaryButton>
          )}
        </StepScreen>
      );

    case "address":
      return (
        <StepScreen
          {...steps.screen}
          question="What is the address?"
          onNext={() => {
            const { address, city } = invalid;
            if (address || city) {
              setProblem({ step, fields: { ...(address && { address }), ...(city && { city }) } });
            } else {
              next();
            }
          }}
        >
          <div ref={fieldsRef} className="space-y-5">
            <Field label="Street or landmark" help="For example: MacArthur Highway, near the church" error={errors.address}>
              {(field) => (
                <Input
                  {...field}
                  value={shop.address}
                  onChange={(e) => setShop({ address: e.target.value })}
                  maxLength={200}
                  autoComplete="street-address"
                  className={INPUT}
                />
              )}
            </Field>
            <Field label="City" error={errors.city}>
              {(field) => (
                <Input
                  {...field}
                  value={shop.city}
                  onChange={(e) => setShop({ city: e.target.value })}
                  maxLength={100}
                  autoComplete="address-level2"
                  className={INPUT}
                />
              )}
            </Field>
          </div>
        </StepScreen>
      );

    case "pin":
      return (
        <StepScreen
          {...steps.screen}
          // Without a Google shop there is no pin yet, so there is nothing to
          // say yes to.
          question={draft.source === "google" ? "Is the red pin on your shop?" : "Where is your shop?"}
          error={shown?.text}
          nextLabel={draft.placed ? "Yes, this is my shop" : "Next"}
          onNext={() => {
            if (!draft.placed || invalid.latitude) {
              say("Please show us where your shop is.");
              return;
            }
            update({ pinChecked: true });
            next();
          }}
        >
          <BusinessLocationPicker
            mode="pin"
            latitude={shop.latitude}
            longitude={shop.longitude}
            placed={draft.placed}
            onPlace={(place) => setShop(place, { placed: true, pinChecked: false })}
            mapHelp={
              draft.source === "google"
                ? "If it is not, tap your shop on the map to move the pin."
                : "Tap your shop on the map. A red pin will show there."
            }
            findText={`${shop.address}, ${shop.city}`}
          />
        </StepScreen>
      );

    case "type":
      return (
        <StepScreen
          {...steps.screen}
          question="What kind of shop is it?"
          error={shown?.text}
          onNext={() => (shop.establishment_type ? next() : say("Please choose one."))}
        >
          {ESTABLISHMENT_TYPES.map((type) => (
            <BigChoice
              key={type}
              selected={shop.establishment_type === type}
              onSelect={() => setShop({ establishment_type: type }, { typeChosen: true })}
              help={TYPE_HELP[type]}
            >
              {ESTABLISHMENT_LABELS[type]}
            </BigChoice>
          ))}
        </StepScreen>
      );

    case "hours":
      return (
        <StepScreen
          {...steps.screen}
          question="When are you open?"
          error={shown?.text}
          onNext={() => {
            const missing = draft.hoursChoice ? hoursProblem(shop.hours) : "Please choose one.";
            if (missing) setProblem({ step, text: missing, fields: { hours: missing } });
            else next();
          }}
        >
          <HoursChoice
            choice={draft.hoursChoice}
            hours={shop.hours}
            error={errors.hours}
            onChange={(hoursChoice, hours) => setShop({ hours }, { hoursChoice })}
          />
        </StepScreen>
      );

    case "check":
      return (
        <StepScreen
          {...steps.screen}
          question="Is everything correct?"
          error={shown?.text}
          nextLabel="Send my shop"
          pending={sending}
          pendingLabel="Sending. Please wait…"
          onNext={send}
        >
          <div className="divide-y divide-zinc-600 rounded-xl border border-zinc-600">
            <Answer label="Name" onChange={() => steps.change("name")} disabled={sending}>
              {shop.name}
            </Answer>
            <Answer
              label="Address"
              onChange={() => {
                update({ askAddress: true });
                steps.change("address");
              }}
              disabled={sending}
            >
              {fullAddress(shop.address, shop.city)}
            </Answer>
            <Answer label="Place on the map" onChange={() => steps.change("pin")} disabled={sending}>
              You checked the red pin.
            </Answer>
            <Answer label="Kind of shop" onChange={() => steps.change("type")} disabled={sending}>
              {shop.establishment_type && ESTABLISHMENT_LABELS[shop.establishment_type]}
            </Answer>
            <Answer label="Open" onChange={() => steps.change("hours")} disabled={sending}>
              {hoursLines(shop.hours).map((line) => (
                <span key={line} className="block">
                  {line}
                </span>
              ))}
            </Answer>
          </div>
          <div ref={fieldsRef}>
            <MoreOptions>
              <OptionalFields values={shop} onChange={setShop} errors={errors} />
              <DistanceChoice
                meters={shop.service_radius_meters}
                onChange={(service_radius_meters) => setShop({ service_radius_meters })}
                error={errors.service_radius_meters}
              />
            </MoreOptions>
          </div>
        </StepScreen>
      );
  }
}

// One object, so "no errors" is not a new value on every render.
const NO_ERRORS: ShopErrors = {};

/** One line on the last screen, with a button to change it. */
function Answer({
  label,
  onChange,
  disabled,
  children,
}: {
  label: string;
  onChange: () => void;
  disabled: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0 flex-1 basis-40">
        <p className="text-base text-zinc-300">{label}</p>
        <p className="text-lg font-semibold break-words text-white">{children}</p>
      </div>
      <SecondaryButton
        onClick={onChange}
        disabled={disabled}
        aria-label={`Change: ${label}`}
        className="min-h-12 w-auto px-4 py-2 text-base"
      >
        Change
      </SecondaryButton>
    </div>
  );
}
