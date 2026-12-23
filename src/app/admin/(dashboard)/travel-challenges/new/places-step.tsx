"use client";

import { useEffect, useState } from "react";
import { Check, MapPin } from "lucide-react";
import {
  Field,
  FieldError,
  Notice,
  PleaseWait,
  PrimaryButton,
  PrimaryLink,
  SecondaryButton,
  SecondaryLink,
  StepScreen,
  tryAction,
} from "@/components/dashboard/merchant-ui";
import { Input } from "@/components/ui/input";
import { listWizardPlaces, type WizardPlace } from "@/lib/actions/questWizard";
import { TRAVEL_CHALLENGE_STOP_COUNT } from "@/lib/validations/marketplace";
import type { PickedPlace } from "./answers";

const NEED = TRAVEL_CHALLENGE_STOP_COUNT;
/** Cards shown at first, and added by each "Show more places". */
const PAGE = 12;

type Nearby = {
  /** null while loading. */
  places: WizardPlace[] | null;
  error: string | null;
  reload: () => void;
};

/** Places near a shop. Loaded early, so they are ready when the owner gets to them. */
export function useNearbyPlaces(shopId: string): Nearby {
  const [tries, setTries] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; places: WizardPlace[]; error: string | null } | null>(null);
  const key = `${shopId} ${tries}`;

  useEffect(() => {
    if (!shopId) return;
    let cancelled = false;
    tryAction(() => listWizardPlaces(shopId)).then((r) => {
      if (cancelled) return;
      setLoaded({
        key,
        places: "places" in r ? r.places : [],
        error: "error" in r ? r.error : null,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [shopId, key]);

  const current = loaded?.key === key ? loaded : null;
  return {
    places: current?.places ?? null,
    error: current?.error ?? null,
    reload: () => setTries((n) => n + 1),
  };
}

/** Finds places by name on the server, because the list holds only the first 60. */
function usePlaceSearch(shopId: string, words: string) {
  const [tries, setTries] = useState(0);
  const [found, setFound] = useState<{ key: string; places: WizardPlace[]; error: string | null } | null>(null);
  const key = `${shopId} ${tries} ${words}`;

  useEffect(() => {
    if (words.length < 2) return;
    let cancelled = false;
    // Waits for a pause in typing.
    const timer = setTimeout(async () => {
      const r = await tryAction(() => listWizardPlaces(shopId, words));
      if (cancelled) return;
      setFound({
        key,
        places: "places" in r ? r.places : [],
        error: "error" in r ? r.error : null,
      });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [shopId, words, key]);

  const current = found?.key === key ? found : null;
  return {
    places: current?.places ?? [],
    error: current?.error ?? null,
    searching: words.length >= 2 && !current,
    retry: () => setTries((n) => n + 1),
  };
}

function distance(m: number) {
  return m < 1000 ? `${m} m away` : `${(m / 1000).toFixed(1)} km away`;
}

export function PlacesStep({
  screen,
  shopId,
  nearby,
  picked,
  onChange,
  onNext,
}: {
  screen: { number: number; total: number; onBack?: () => void; error?: string };
  shopId: string;
  nearby: Nearby;
  picked: PickedPlace[];
  onChange: (picked: PickedPlace[]) => void;
  onNext: (missing: string | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [full, setFull] = useState(false);
  // Counts taps, so the same message is read out again.
  const [taps, setTaps] = useState(0);
  const words = query.trim().toLowerCase();
  const search = usePlaceSearch(shopId, words);

  const { error: problem, ...step } = screen;
  const { places, error } = nearby;

  if (error) {
    return (
      <StepScreen {...step} question={`Choose ${NEED} places`}>
        <Notice tone="error">{error}</Notice>
        <PrimaryButton onClick={nearby.reload}>Try again</PrimaryButton>
      </StepScreen>
    );
  }
  if (!places) {
    return (
      <StepScreen {...step} question={`Choose ${NEED} places`}>
        <PleaseWait>Looking for places near your shop…</PleaseWait>
      </StepScreen>
    );
  }
  if (places.length < NEED) {
    const count = places.length === 0 ? "no places" : `only ${places.length} place${places.length === 1 ? "" : "s"}`;
    return (
      <StepScreen {...step} question={`We found ${count} near your shop. You need ${NEED}.`}>
        <PrimaryLink href="/help">Get help</PrimaryLink>
        <SecondaryLink href="/admin/travel-challenges?advanced=1">Add places myself</SecondaryLink>
      </StepScreen>
    );
  }

  const isPicked = (id: string) => picked.some((p) => p.id === id);
  const matches = places.filter((p) => p.name.toLowerCase().includes(words));
  const results = words
    ? [...matches, ...search.places.filter((p) => !matches.some((m) => m.id === p.id))]
    : places;
  const visible = results.slice(0, shown);
  // Chosen places found by searching must stay in sight, or they could not be
  // taken out again.
  const hiddenPicks = words ? [] : picked.filter((p) => !visible.some((v) => v.id === p.id));

  function change(next: PickedPlace[]) {
    setFull(false);
    onChange(next);
  }

  function toggle({ id, name, imageUrl }: PickedPlace) {
    if (isPicked(id)) change(picked.filter((p) => p.id !== id));
    else if (picked.length >= NEED) {
      setFull(true);
      setTaps((n) => n + 1);
    } else change([...picked, { id, name, imageUrl }]);
  }

  function chooseForMe() {
    const extra = (places ?? [])
      .filter((p) => !isPicked(p.id))
      .slice(0, NEED - picked.length)
      .map(({ id, name, imageUrl }) => ({ id, name, imageUrl }));
    setQuery("");
    change([...picked, ...extra]);
  }

  const missing = NEED - picked.length;
  const message = full ? `You already have ${NEED}. Tap a chosen place to take it out first.` : problem;

  return (
    // No onNext here: Next is in the bar below, always in reach of a long list.
    <StepScreen number={step.number} total={step.total} question={`Choose ${NEED} places`} help="These places are near your shop.">
      {missing > 0 && (
        <SecondaryButton onClick={chooseForMe}>
          {picked.length === 0 ? "Choose for me" : `Choose the other ${missing} for me`}
        </SecondaryButton>
      )}

      <Field label="Or find a place by name">
        {(props) => (
          <Input
            {...props}
            type="search"
            value={query}
            maxLength={100}
            autoComplete="off"
            enterKeyHint="search"
            onChange={(e) => {
              setQuery(e.target.value);
              setShown(PAGE);
            }}
            onKeyDown={(e) => {
              // Closes the phone keyboard, so the results can be seen.
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
          />
        )}
      </Field>

      <div role="status" className="text-base text-zinc-300 empty:hidden">
        {search.searching
          ? "Looking…"
          : words && !search.error && results.length === 0
            ? "We found no place with that name near your shop."
            : null}
      </div>
      {words && search.error && (
        <div className="space-y-3">
          <FieldError>{search.error}</FieldError>
          <SecondaryButton onClick={search.retry}>Try again</SecondaryButton>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        {hiddenPicks.map((p) => (
          <PlaceCard key={p.id} place={p} selected onSelect={() => toggle(p)} />
        ))}
        {visible.map((p) => (
          <PlaceCard
            key={p.id}
            place={p}
            detail={distance(p.distanceMeters)}
            own={p.isOwnBusiness}
            selected={isPicked(p.id)}
            onSelect={() => toggle(p)}
          />
        ))}
      </div>
      {results.length > shown && (
        <SecondaryButton onClick={() => setShown((n) => n + PAGE)}>Show more places</SecondaryButton>
      )}

      <div className="sticky bottom-0 z-20 space-y-3 rounded-xl border border-zinc-600 bg-zinc-950 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <p role="status" className="text-center text-lg font-semibold text-white">
          {picked.length} of {NEED} chosen
        </p>
        <FieldError key={taps}>{message}</FieldError>
        <div className="grid grid-cols-2 gap-3">
          <SecondaryButton onClick={step.onBack} className="px-3">
            Back
          </SecondaryButton>
          <PrimaryButton
            className="px-3"
            onClick={() => {
              setFull(false);
              setTaps((n) => n + 1);
              onNext(missing > 0 ? `Please choose ${missing} more place${missing === 1 ? "" : "s"}.` : null);
            }}
          >
            Next
          </PrimaryButton>
        </div>
      </div>
    </StepScreen>
  );
}

function PlaceCard({
  place,
  detail,
  own = false,
  selected,
  onSelect,
}: {
  place: PickedPlace;
  detail?: string;
  own?: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      // The scroll margin keeps a focused card clear of the bar at the bottom.
      className={`flex min-w-0 scroll-mb-48 flex-col overflow-hidden rounded-xl border-2 text-left ${
        selected ? "border-red-500 bg-red-600/20" : "border-zinc-600 bg-zinc-900 hover:bg-zinc-800"
      }`}
    >
      {place.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={place.imageUrl} alt="" loading="lazy" className="aspect-[4/3] w-full bg-zinc-800 object-cover" />
      ) : (
        <span className="flex aspect-[4/3] w-full items-center justify-center bg-zinc-800">
          <MapPin className="size-10 text-zinc-400" aria-hidden />
        </span>
      )}
      <span className="block space-y-1 p-2.5">
        <span className="line-clamp-2 text-base leading-snug font-semibold break-words text-white">{place.name}</span>
        {own && <span className="block text-base font-semibold text-green-400">Your shop</span>}
        {detail && !own && <span className="block text-base text-zinc-300">{detail}</span>}
        {selected && (
          <span className="flex items-center gap-1 text-base font-semibold text-white">
            <Check className="size-5 shrink-0 text-green-400" aria-hidden /> Chosen
          </span>
        )}
      </span>
    </button>
  );
}
