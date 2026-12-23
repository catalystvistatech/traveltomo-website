"use client";

// "Change shop details": one page with everything about a shop that already
// exists. New shops use business-setup.tsx, which shares the checks and the
// hours, distance and contact parts below.

import { useEffect, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  BigChoice,
  Field,
  FieldError,
  MoreOptions,
  NO_CONNECTION,
  PAGE_IS_OLD,
  Notice,
  PrimaryButton,
  SecondaryButton,
  SOMETHING_WRONG,
  tryAction,
  type FieldInputProps,
} from "@/components/dashboard/merchant-ui";
import { upsertBusiness, submitBusinessForVerification } from "@/lib/actions/business";
import {
  ESTABLISHMENT_LABELS,
  ESTABLISHMENT_TYPES,
  type BusinessHoursInput,
  type EstablishmentType,
  type ExtendedBusinessInput,
} from "@/lib/validations/marketplace";
import { BusinessLocationPicker } from "@/components/business-location-picker";
import { MAX_SERVICE_RADIUS_M, MIN_SERVICE_RADIUS_M } from "@/lib/constants/service-radius";

export const DAYS: (keyof BusinessHoursInput)[] = [
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
];

const INPUT = "h-auto min-h-12 border-zinc-500 bg-zinc-900 text-white";

// ─── Checking the answers ──────────────────────────────────────────────────

export type ShopErrors = Partial<Record<keyof ExtendedBusinessInput, string>>;

/** A shop that may still miss its type. */
export type ShopAnswers = Omit<ExtendedBusinessInput, "establishment_type"> & {
  establishment_type: EstablishmentType | null;
};

const PROBLEMS: ShopErrors = {
  name: "Please type the name of your shop, from 2 to 100 letters.",
  description: "This is too long. Please make it shorter.",
  address: "Please type the street or a landmark near your shop.",
  city: "Please type the city.",
  establishment_type: "Please choose the kind of shop.",
  latitude: "Please show us where your shop is.",
  longitude: "Please show us where your shop is.",
  google_place_id: "Please show us where your shop is.",
  service_radius_meters: `Please type a distance from ${MIN_SERVICE_RADIUS_M / 1000} to ${MAX_SERVICE_RADIUS_M / 1000} km.`,
  contact_phone: "This phone number is too long. Please check it.",
  contact_email: "Please check the email. It should look like name@gmail.com.",
  website: "Please check the website. It should look like facebook.com/myshop.",
  hours: "Please check your opening hours.",
};

/** Address and city in one line. Google's address often has the city already. */
export function fullAddress(address: string, city: string): string {
  return !city || address.toLowerCase().includes(city.toLowerCase()) ? address : `${address}, ${city}`;
}

/** "facebook.com/myshop" is what people type, but the server needs https://. */
function withHttps(website: string | undefined): string {
  const text = (website ?? "").trim();
  return !text || /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
}

function isWebsite(website: string): boolean {
  try {
    const url = new URL(website);
    return /^https?:$/.test(url.protocol) && url.hostname.includes(".");
  } catch {
    return false;
  }
}

/** The full shop as the server expects it. */
export function toShop(answers: ShopAnswers): ExtendedBusinessInput {
  return {
    ...answers,
    // Checked by checkShop() first.
    establishment_type: answers.establishment_type as EstablishmentType,
    name: answers.name.trim(),
    description: (answers.description ?? "").trim(),
    address: answers.address.trim(),
    city: answers.city.trim(),
    contact_phone: (answers.contact_phone ?? "").trim(),
    contact_email: (answers.contact_email ?? "").trim(),
    website: withHttps(answers.website),
  };
}

export function hoursProblem(hours: BusinessHoursInput): string | undefined {
  if (DAYS.every((d) => hours[d].closed)) return "Please choose at least one day when you are open.";
  const day = DAYS.find((d) => !hours[d].closed && !(hours[d].open && hours[d].close));
  return day && `Please choose the opening and closing time for ${dayName(day)}.`;
}

/** The server's rules in plain words, so the owner sees them before sending. */
export function checkShop(answers: ShopAnswers): ShopErrors {
  const shop = toShop(answers);
  const errors: ShopErrors = {};
  const need = (field: keyof ShopErrors, ok: boolean) => {
    if (!ok) errors[field] = PROBLEMS[field];
  };
  const between = (n: number, min: number, max: number) => Number.isFinite(n) && n >= min && n <= max;

  need("name", between(shop.name.length, 2, 100));
  need("address", shop.address.length >= 5);
  if (shop.address.length > 200) errors.address = "This address is too long. Please make it shorter.";
  need("city", between(shop.city.length, 2, 100));
  need("latitude", between(shop.latitude, -90, 90) && between(shop.longitude, -180, 180));
  need("establishment_type", !!answers.establishment_type);
  const hours = hoursProblem(shop.hours);
  if (hours) errors.hours = hours;
  need("description", (shop.description ?? "").length <= 500);
  need("contact_phone", (shop.contact_phone ?? "").length <= 30);
  need("contact_email", !shop.contact_email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(shop.contact_email));
  need("website", !shop.website || isWebsite(shop.website));
  need(
    "service_radius_meters",
    between(shop.service_radius_meters, MIN_SERVICE_RADIUS_M, MAX_SERVICE_RADIUS_M)
  );
  return errors;
}

/** Sorts what the server answered into errors per field and one general error. */
export function readShopError(error: unknown): { fields: ShopErrors; general?: string } {
  if (error === NO_CONNECTION || error === PAGE_IS_OLD || error === SOMETHING_WRONG) {
    return { fields: {}, general: error };
  }
  if (error && typeof error === "object" && !("_form" in error)) {
    const fields: ShopErrors = {};
    for (const key of Object.keys(error) as (keyof ShopErrors)[]) {
      if (PROBLEMS[key]) fields[key] = PROBLEMS[key];
    }
    if (Object.keys(fields).length > 0) return { fields };
  }
  const text =
    error && typeof error === "object" && "_form" in error
      ? String((error as { _form: string[] })._form[0])
      : String(error);
  if (/plan/i.test(text)) {
    return {
      fields: {},
      general: "Your plan does not allow one more shop. Open Plan and payment to see other plans.",
    };
  }
  if (/pending admin approval/i.test(text)) {
    return { fields: {}, general: "We are still checking your account. You can do this after we approve it." };
  }
  if (/not authenticated/i.test(text)) {
    return { fields: {}, general: "You are signed out. Please sign in again." };
  }
  return {
    fields: {},
    general: "We could not save your shop. Please try again. If it happens again, ask us for help.",
  };
}

/**
 * Moves to the first field with an error, and opens the closed section it is
 * in. Put the returned ref around the fields. `place` is the question shown.
 */
export function useFirstError(errors: ShopErrors, place = "") {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (Object.keys(errors).length === 0) return;
    const field = ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!field) return;
    field.closest("details")?.setAttribute("open", "");
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: "center" });
  }, [errors, place]);
  return ref;
}

// ─── Opening hours ─────────────────────────────────────────────────────────

export type HoursPreset = "everyday" | "weekdays" | "custom";

function presetHours(preset: Exclude<HoursPreset, "custom">): BusinessHoursInput {
  const open = { open: "09:00", close: preset === "everyday" ? "22:00" : "18:00", closed: false };
  const closed = { open: "09:00", close: "18:00", closed: true };
  return Object.fromEntries(
    DAYS.map((d) => [d, preset === "weekdays" && (d === "saturday" || d === "sunday") ? closed : open])
  ) as BusinessHoursInput;
}

function detectPreset(hours: BusinessHoursInput): HoursPreset {
  const same = (a: BusinessHoursInput) => DAYS.every((d) => JSON.stringify(a[d]) === JSON.stringify(hours[d]));
  if (same(presetHours("everyday"))) return "everyday";
  if (same(presetHours("weekdays"))) return "weekdays";
  return "custom";
}

function dayName(day: keyof BusinessHoursInput): string {
  return day[0].toUpperCase() + day.slice(1);
}

/** "09:30" -> "9:30 AM", with a space that never breaks over two lines. */
function clock(time: string): string {
  const [hour, minute] = time.split(":");
  const h = Number(hour);
  return `${h % 12 || 12}${minute === "00" ? "" : `:${minute}`}\u00a0${h < 12 ? "AM" : "PM"}`;
}

/** Hours in words, with equal days together: "Monday to Friday, 9 AM to 6 PM". */
export function hoursLines(hours: BusinessHoursInput): string[] {
  const text = (d: keyof BusinessHoursInput) => {
    const { open, close, closed } = hours[d];
    if (closed) return "closed";
    return open && close ? `${clock(open)} to ${clock(close)}` : "open";
  };
  const groups: { days: (keyof BusinessHoursInput)[]; text: string }[] = [];
  for (const d of DAYS) {
    const last = groups.at(-1);
    if (last?.text === text(d)) last.days.push(d);
    else groups.push({ days: [d], text: text(d) });
  }
  return groups.map(({ days, text: when }) => {
    const first = dayName(days[0]);
    const last = dayName(days[days.length - 1]);
    const label =
      days.length === 7
        ? "Every day"
        : days.length === 1
          ? first
          : `${first} ${days.length === 2 ? "and" : "to"} ${last}`;
    return `${label}, ${when}`;
  });
}

/** Three choices, and a day-by-day table for "Other times". */
export function HoursChoice({
  choice,
  hours,
  onChange,
  error,
}: {
  /** null: nothing chosen yet. */
  choice: HoursPreset | null;
  hours: BusinessHoursInput;
  onChange: (choice: HoursPreset, hours: BusinessHoursInput) => void;
  /** Marks the fields to fix. The sentence itself is shown by the parent. */
  error?: string;
}) {
  const noDay = DAYS.every((d) => hours[d].closed);

  function setDay(day: keyof BusinessHoursInput, patch: Partial<BusinessHoursInput["monday"]>) {
    onChange("custom", { ...hours, [day]: { ...hours[day], ...patch } });
  }

  return (
    <div className="space-y-3">
      <BigChoice selected={choice === "everyday"} onSelect={() => onChange("everyday", presetHours("everyday"))}>
        Every day, 9&nbsp;AM to 10&nbsp;PM
      </BigChoice>
      <BigChoice selected={choice === "weekdays"} onSelect={() => onChange("weekdays", presetHours("weekdays"))}>
        Monday to Friday, 9&nbsp;AM to 6&nbsp;PM
      </BigChoice>
      <BigChoice selected={choice === "custom"} onSelect={() => onChange("custom", hours)}>
        Other times
      </BigChoice>

      {choice === "custom" && (
        <div className="space-y-3">
          <div className="divide-y divide-zinc-600 rounded-xl border border-zinc-600">
            {DAYS.map((d) => {
              const h = hours[d];
              const name = dayName(d);
              return (
                <div key={d} role="group" aria-label={name} className="space-y-3 p-4">
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 text-base text-white">
                    <input
                      type="checkbox"
                      checked={!h.closed}
                      aria-invalid={error && noDay ? true : undefined}
                      onChange={(e) => setDay(d, { closed: !e.target.checked })}
                      className="size-7 shrink-0 accent-red-600"
                    />
                    <span>
                      <span className="font-semibold">{name}</span>: {h.closed ? "closed" : "open"}
                    </span>
                  </label>
                  {!h.closed && (
                    <div className="grid gap-3 min-[420px]:grid-cols-2">
                      <label className="block space-y-1 text-base text-zinc-200">
                        <span>Opens at</span>
                        <Input
                          type="time"
                          value={h.open ?? ""}
                          aria-invalid={error && !h.open ? true : undefined}
                          onChange={(e) => setDay(d, { open: e.target.value })}
                          className={INPUT}
                        />
                      </label>
                      <label className="block space-y-1 text-base text-zinc-200">
                        <span>Closes at</span>
                        <Input
                          type="time"
                          value={h.close ?? ""}
                          aria-invalid={error && !h.close ? true : undefined}
                          onChange={(e) => setDay(d, { close: e.target.value })}
                          className={INPUT}
                        />
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <SecondaryButton
            onClick={() =>
              onChange(
                "custom",
                Object.fromEntries(DAYS.map((d) => [d, { ...hours.monday }])) as BusinessHoursInput
              )
            }
          >
            Use the Monday times for every day
          </SecondaryButton>
        </div>
      )}
    </div>
  );
}

// ─── Fields most owners leave alone ────────────────────────────────────────

/** Number box that keeps half-typed text such as "15." while typing. */
function NumberInput({
  value,
  onValue,
  onDone,
  scale = 1,
  ...field
}: FieldInputProps & {
  value: number;
  /** NaN when the text is not a number. */
  onValue: (value: number) => void;
  /** Called when the owner leaves the box after typing a number. */
  onDone?: () => void;
  /** Stored units for each shown unit, such as 1000 meters for 1 km. */
  scale?: number;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const valid = Number.isFinite(value);
  return (
    <Input
      {...field}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={focused || !valid ? (typed ?? (valid ? String(value / scale) : "")) : String(value / scale)}
      onChange={(e) => {
        const text = e.target.value;
        setTyped(text);
        const number = text.trim() === "" ? NaN : Number(text.trim().replace(",", "."));
        onValue(scale === 1 ? number : Math.round(number * scale));
      }}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        if (!valid) return;
        if (typed !== null) onDone?.();
        setTyped(null);
      }}
      className={INPUT}
    />
  );
}

const REACH_OPTIONS = [
  { meters: 1000, title: "Walking distance", hint: "1 km" },
  { meters: 2000, title: "Neighborhood", hint: "2 km" },
  { meters: 5000, title: "Whole city", hint: "5 km" },
  { meters: 10000, title: "The region", hint: "10 km" },
];

export function DistanceChoice({
  meters,
  onChange,
  error,
}: {
  meters: number;
  onChange: (meters: number) => void;
  error?: string;
}) {
  const [other, setOther] = useState(!REACH_OPTIONS.some((o) => o.meters === meters));
  const showOther = other || !!error;
  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 text-base font-semibold text-white">How far away can travelers see you?</legend>
      <p className="text-base text-zinc-300">Travelers inside this distance can see your quests.</p>
      {REACH_OPTIONS.map((o) => (
        <BigChoice
          key={o.meters}
          selected={!showOther && meters === o.meters}
          onSelect={() => {
            setOther(false);
            onChange(o.meters);
          }}
          help={o.hint}
        >
          {o.title}
        </BigChoice>
      ))}
      <BigChoice selected={showOther} onSelect={() => setOther(true)}>
        Another distance
      </BigChoice>
      {showOther && (
        <Field label="Distance in km" error={error}>
          {(field) => <NumberInput {...field} value={meters} onValue={onChange} scale={1000} />}
        </Field>
      )}
    </fieldset>
  );
}

type OptionalDetails = Pick<
  ExtendedBusinessInput,
  "description" | "contact_phone" | "contact_email" | "website"
>;

/** Description, phone, email and website. All can stay empty. */
export function OptionalFields({
  values,
  onChange,
  errors,
}: {
  values: OptionalDetails;
  onChange: (patch: Partial<OptionalDetails>) => void;
  errors: ShopErrors;
}) {
  return (
    <>
      <p className="text-base text-zinc-300">You can leave these empty.</p>
      <Field label="About your shop" help="For example: Famous for spicy noodles." error={errors.description}>
        {(field) => (
          <Textarea
            {...field}
            value={values.description ?? ""}
            onChange={(e) => onChange({ description: e.target.value })}
            rows={3}
            maxLength={500}
            className="min-h-24 border-zinc-500 bg-zinc-900 text-white"
          />
        )}
      </Field>
      <Field label="Phone" error={errors.contact_phone}>
        {(field) => (
          <Input
            {...field}
            type="tel"
            autoComplete="tel"
            value={values.contact_phone ?? ""}
            onChange={(e) => onChange({ contact_phone: e.target.value })}
            placeholder="0917 123 4567"
            className={INPUT}
          />
        )}
      </Field>
      <Field label="Email" error={errors.contact_email}>
        {(field) => (
          <Input
            {...field}
            type="email"
            autoComplete="email"
            value={values.contact_email ?? ""}
            onChange={(e) => onChange({ contact_email: e.target.value })}
            className={INPUT}
          />
        )}
      </Field>
      <Field label="Website or Facebook page" error={errors.website}>
        {(field) => (
          <Input
            {...field}
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoComplete="url"
            value={values.website ?? ""}
            onChange={(e) => onChange({ website: e.target.value })}
            placeholder="facebook.com/myshop"
            className={INPUT}
          />
        )}
      </Field>
    </>
  );
}

// ─── Change shop details ───────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-xl border border-zinc-600 bg-zinc-950/40 p-4">
      <h2 className="text-lg font-semibold text-white">{title}</h2>
      {children}
    </section>
  );
}

export function BusinessForm({
  businessId,
  initialForm,
  initialStatus,
  notes,
  needsReview,
  onSaved,
  onCancel,
}: {
  businessId: string;
  initialForm: ExtendedBusinessInput;
  initialStatus: string;
  /** What TravelTomo asked the owner to fix. */
  notes?: string | null;
  /** False for superadmins, whose shops are approved at once. */
  needsReview: boolean;
  /** Gets one sentence that says what happened. */
  onSaved: (message: string) => void;
  onCancel: () => void;
}) {
  const [start] = useState(initialForm);
  const [form, setForm] = useState<ExtendedBusinessInput>(initialForm);
  const [hoursPreset, setHoursPreset] = useState<HoursPreset>(() => detectPreset(initialForm.hours));
  const [errors, setErrors] = useState<ShopErrors>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [saving, setSaving] = useState<"send" | "keep" | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  // A new key opens the map again at the new place.
  const [mapKey, setMapKey] = useState(0);
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<{ name: string; address: string } | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const fieldsRef = useFirstError(errors);

  const unsent = initialStatus === "unsubmitted";
  const placeError = errors.latitude ?? errors.longitude ?? errors.google_place_id;

  useEffect(() => {
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  function change(patch: Partial<ExtendedBusinessInput>) {
    setForm((f) => ({ ...f, ...patch }));
    setGeneral(null);
    // Clear all of them: a shorter list would move the focus while typing.
    setErrors({});
  }

  async function save(how: "send" | "keep") {
    if (saving) return;
    setGeneral(null);

    const problems = checkShop(form);
    // Hours saved before this check existed must not block other changes.
    if (JSON.stringify(form.hours) === JSON.stringify(start.hours)) delete problems.hours;
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;

    // Saving takes an approved shop offline, so never do it for nothing.
    const unchanged = JSON.stringify(form) === JSON.stringify(start);
    if (unchanged && !unsent && initialStatus !== "rejected") {
      setGeneral("You have not changed anything yet.");
      return;
    }

    setSaving(how);
    const result = await tryAction(() => upsertBusiness(toShop(form), businessId));
    if ("error" in result) {
      setSaving(null);
      const { fields, general: message } = readShopError(result.error);
      setErrors(fields);
      setGeneral(message ?? null);
      return;
    }
    if (unsent && how === "send") {
      const sent = await tryAction(() => submitBusinessForVerification(businessId));
      if ("error" in sent) {
        setSaving(null);
        setGeneral("Your changes are saved, but your shop is not sent yet. Please tap the red button again.");
        return;
      }
    }
    // The buttons stay off: the page closes this form when it has loaded again.
    onSaved(savedMessage(initialStatus, how === "send", needsReview));
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save("send");
      }}
      className="mx-auto w-full max-w-2xl space-y-6"
    >
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="text-2xl leading-tight font-bold break-words text-white outline-none sm:text-3xl"
      >
        Change shop details
      </h1>

      {initialStatus === "rejected" && (
        <Notice tone="warning" title="Please fix your shop details.">
          {notes && <p className="whitespace-pre-line">{notes}</p>}
        </Notice>
      )}

      <div ref={fieldsRef} className="space-y-6">
        <Section title="Name and kind of shop">
          <Field label="Name of your shop" error={errors.name}>
            {(field) => (
              <Input
                {...field}
                value={form.name}
                onChange={(e) => change({ name: e.target.value })}
                maxLength={100}
                className={INPUT}
              />
            )}
          </Field>
          <Field label="What kind of shop is it?" error={errors.establishment_type}>
            {(field) => (
              <select
                {...field}
                value={form.establishment_type}
                onChange={(e) => change({ establishment_type: e.target.value as EstablishmentType })}
                className="min-h-12 w-full rounded-lg border border-zinc-500 bg-zinc-900 px-3 text-base text-white"
              >
                {ESTABLISHMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {ESTABLISHMENT_LABELS[t]}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </Section>

        <Section title="Where is your shop?">
          <Field label="Street or landmark" error={errors.address}>
            {(field) => (
              <Input
                {...field}
                value={form.address}
                onChange={(e) => change({ address: e.target.value })}
                maxLength={200}
                className={INPUT}
              />
            )}
          </Field>
          <Field label="City" error={errors.city}>
            {(field) => (
              <Input
                {...field}
                value={form.city}
                onChange={(e) => change({ city: e.target.value })}
                maxLength={100}
                className={INPUT}
              />
            )}
          </Field>
          {mapOpen ? (
            <BusinessLocationPicker
              key={mapKey}
              mode="pin"
              latitude={form.latitude}
              longitude={form.longitude}
              placed
              onPlace={change}
              mapHelp="The red pin must be on your shop. To move it, tap your shop on the map."
            />
          ) : (
            // The map stays closed so a stray tap cannot move the shop.
            <SecondaryButton onClick={() => setMapOpen(true)}>
              <MapPin className="size-6 shrink-0 text-red-400" aria-hidden />
              See or move the red pin on the map
            </SecondaryButton>
          )}
          <FieldError>{placeError}</FieldError>
        </Section>

        <Section title="When are you open?">
          <FieldError>{errors.hours}</FieldError>
          <HoursChoice
            choice={hoursPreset}
            hours={form.hours}
            error={errors.hours}
            onChange={(preset, hours) => {
              setHoursPreset(preset);
              change({ hours });
            }}
          />
        </Section>

        <MoreOptions>
          <OptionalFields values={form} onChange={change} errors={errors} />
          <DistanceChoice
            meters={form.service_radius_meters}
            onChange={(service_radius_meters) => change({ service_radius_meters })}
            error={errors.service_radius_meters}
          />
          <div className="space-y-3 border-t border-zinc-600 pt-4">
            <h3 className="text-base font-semibold text-white">Find your shop on Google again</h3>
            <p className="text-base text-zinc-300">This changes the address, the city and the red pin.</p>
            <BusinessLocationPicker
              mode="search"
              text={search}
              onTextChange={(text) => {
                setSearch(text);
                setPicked(null);
              }}
              chosen={picked}
              onUnpick={() => setPicked(null)}
              onPick={(place) => {
                const address = (place.address ?? place.name).slice(0, 200);
                setPicked({ name: place.name, address });
                change({
                  address,
                  city: place.city ?? form.city,
                  latitude: place.lat,
                  longitude: place.lng,
                  google_place_id: place.placeId,
                });
                setMapKey((k) => k + 1);
              }}
              notFoundHelp="Check the spelling, or type the address above."
              biasLat={start.latitude}
              biasLng={start.longitude}
            />
          </div>
          <div className="space-y-3 border-t border-zinc-600 pt-4">
            <h3 className="text-base font-semibold text-white">Map numbers</h3>
            <p className="text-base text-zinc-300">Change these only if you know the exact numbers.</p>
            <Field label="Latitude" error={errors.latitude}>
              {(field) => (
                <NumberInput
                  {...field}
                  value={form.latitude}
                  onValue={(latitude) => change({ latitude, google_place_id: null })}
                  onDone={() => setMapKey((k) => k + 1)}
                />
              )}
            </Field>
            <Field label="Longitude">
              {(field) => (
                <NumberInput
                  {...field}
                  value={form.longitude}
                  onValue={(longitude) => change({ longitude, google_place_id: null })}
                  onDone={() => setMapKey((k) => k + 1)}
                />
              )}
            </Field>
          </div>
        </MoreOptions>
      </div>

      <div className="space-y-3">
        {needsReview && initialStatus === "approved" && (
          <Notice tone="warning">
            <p className="font-semibold">
              After you save, we must check your shop again. Travelers cannot see it until we approve it.
            </p>
          </Notice>
        )}
        <FieldError>{general}</FieldError>
        <PrimaryButton
          type="submit"
          pending={saving === "send"}
          disabled={saving !== null}
          pendingLabel="Saving. Please wait…"
        >
          {unsent ? "Save and send my shop" : initialStatus === "rejected" ? "Save and send again" : "Save"}
        </PrimaryButton>
        {unsent && (
          <SecondaryButton
            onClick={() => save("keep")}
            pending={saving === "keep"}
            disabled={saving !== null}
            pendingLabel="Saving. Please wait…"
          >
            Save, but do not send yet
          </SecondaryButton>
        )}
        <SecondaryButton onClick={onCancel} disabled={saving !== null}>
          Go back without saving
        </SecondaryButton>
      </div>
    </form>
  );
}

/** Says truthfully what saving did, from the status rules in upsertBusiness. */
function savedMessage(status: string, sent: boolean, needsReview: boolean): string {
  const saved = "Your changes are saved.";
  if (!needsReview) return saved;
  switch (status) {
    case "approved":
    case "rejected":
      return `${saved} We will check your shop again. You do not need to do anything now.`;
    case "pending":
      return `${saved} We are checking your shop. You do not need to do anything now.`;
    case "suspended":
      return `${saved} Your shop is still paused by TravelTomo.`;
    default:
      return sent
        ? `${saved} We will check your shop. You do not need to do anything now.`
        : `${saved} Your shop is not sent yet.`;
  }
}
