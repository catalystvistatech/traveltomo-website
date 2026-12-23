"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { APIProvider, Map, Marker, useApiLoadingStatus, useMap } from "@vis.gl/react-google-maps";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  BigChoice,
  Field,
  FieldError,
  Notice,
  SecondaryButton,
  SecondaryLink,
} from "@/components/dashboard/merchant-ui";
import { Loader2, LocateFixed, MapPin, Search } from "lucide-react";

const MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? "";

/**
 * Single prediction returned by `/v1/places/autocomplete`.
 */
export interface PlacePrediction {
  placeId: string;
  name: string;
  address: string | null;
  city: string | null;
  lat: number;
  lng: number;
  category: string | null;
}

export interface BusinessLocationValue {
  name?: string;
  address: string;
  city: string;
  latitude: number;
  longitude: number;
  google_place_id?: string | null;
}

interface FullProps {
  mode?: "full";
  value: BusinessLocationValue;
  onChange: (patch: Partial<BusinessLocationValue>) => void;
  /** Called with the full Google result when the merchant picks one (e.g.
   *  to pre-fill the business type from its category). */
  onPick?: (prediction: PlacePrediction) => void;
  biasLat?: number | null;
  biasLng?: number | null;
}

interface SearchProps {
  mode: "search";
  /** What the owner typed. Kept by the parent, for shops that are not found. */
  text: string;
  onTextChange: (text: string) => void;
  /** The shop picked from the list. The search stops while it is set. */
  chosen: { name: string; address: string } | null;
  onPick: (prediction: PlacePrediction) => void;
  /** The picked shop is the wrong one: show the list again. */
  onUnpick: () => void;
  /** What to do when the shop is not found. */
  notFoundHelp: string;
  biasLat: number;
  biasLng: number;
}

interface PinProps {
  mode: "pin";
  latitude: number;
  longitude: number;
  /** False until somebody showed the place. No pin is drawn before that. */
  placed: boolean;
  onPlace: (place: { latitude: number; longitude: number; google_place_id: null }) => void;
  /** How to use the map. Hidden while the map does not work. */
  mapHelp: string;
  /** Address to open the map near while there is no pin. It never sets the pin. */
  findText?: string;
}

/**
 * Three modes:
 *   - "full" (default): search, map, address and coordinates together, for staff
 *   - "search": find a shop on Google by name
 *   - "pin": show or move the red pin on a map that can be moved
 */
export function BusinessLocationPicker(props: FullProps | SearchProps | PinProps) {
  if (props.mode === "search") return <PlaceSearch {...props} />;
  if (props.mode === "pin") return <PinMap {...props} />;
  return <FullPicker {...props} />;
}

/** Debounced Google Places search. `attempt` runs the same search again. */
function usePlaceSearch(
  query: string,
  biasLatitude: number | null,
  biasLongitude: number | null,
  attempt = 0
) {
  const [predictions, setPredictions] = useState<PlacePrediction[]>([]);
  const [showResults, setShowResults] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const latestQueryRef = useRef(0);

  // Debounced autocomplete -- 300 ms, stale-request guard via requestId.
  useEffect(() => {
    const trimmed = query.trim();
    const requestId = ++latestQueryRef.current;

    if (trimmed.length < 2) {
      queueMicrotask(() => {
        if (requestId !== latestQueryRef.current) return;
        setPredictions([]);
        setSearchError(null);
      });
      return;
    }

    const timeout = setTimeout(async () => {
      setIsSearching(true);
      setSearchError(null);
      try {
        const params = new URLSearchParams({ q: trimmed });
        if (biasLatitude != null && biasLongitude != null) {
          params.set("lat", String(biasLatitude));
          params.set("lng", String(biasLongitude));
        }
        const res = await fetch(`/v1/places/autocomplete?${params.toString()}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { data?: PlacePrediction[] };
        if (requestId !== latestQueryRef.current) return;
        setPredictions(json.data ?? []);
        setShowResults(true);
      } catch (error) {
        if (requestId !== latestQueryRef.current) return;
        setSearchError(
          error instanceof Error ? error.message : "Search failed"
        );
        setPredictions([]);
      } finally {
        if (requestId === latestQueryRef.current) setIsSearching(false);
      }
    }, 300);

    return () => clearTimeout(timeout);
  }, [query, biasLatitude, biasLongitude, attempt]);

  return { predictions, setPredictions, showResults, setShowResults, isSearching, searchError };
}

/**
 * Staff location picker:
 *   - Debounced Google Places autocomplete dropdown (server-side proxy)
 *   - Interactive Google Maps preview that updates on every selection
 *   - Draggable marker for fine-tuning (updates lat/lng on drag end)
 *   - Manual coordinate entry fallback for off-Google businesses
 */
function FullPicker({
  value,
  onChange,
  onPick,
  biasLat,
  biasLng,
}: FullProps) {
  const [query, setQuery] = useState("");
  const [manualOverride, setManualOverride] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const biasLatitude = biasLat ?? value.latitude ?? null;
  const biasLongitude = biasLng ?? value.longitude ?? null;

  const { predictions, setPredictions, showResults, setShowResults, isSearching, searchError } =
    usePlaceSearch(query, biasLatitude, biasLongitude);

  // Dismiss dropdown on outside click.
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setShowResults(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [setShowResults]);

  const handleSelect = useCallback(
    (prediction: PlacePrediction) => {
      const patch: Partial<BusinessLocationValue> = {
        address: prediction.address ?? prediction.name,
        city: prediction.city ?? value.city,
        latitude: prediction.lat,
        longitude: prediction.lng,
        google_place_id: prediction.placeId,
      };
      if (!value.name || value.name.trim().length === 0) {
        patch.name = prediction.name;
      }
      onChange(patch);
      onPick?.(prediction);
      setQuery("");
      setShowResults(false);
      setPredictions([]);
      setManualOverride(false);
    },
    [onChange, onPick, setPredictions, setShowResults, value.city, value.name]
  );

  // Show map once a location has been selected (via autocomplete or manual entry).
  const hasPin =
    Number.isFinite(value.latitude) &&
    Number.isFinite(value.longitude) &&
    !(value.latitude === 0 && value.longitude === 0) &&
    !!(value.google_place_id || value.address?.trim());

  const center = hasPin
    ? { lat: value.latitude, lng: value.longitude }
    : null;

  return (
    <div className="space-y-3" ref={containerRef}>
      {/* ?? Search ?? */}
      <div className="space-y-2">
        <Label className="text-zinc-300">Search for your business *</Label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => {
              if (predictions.length > 0) setShowResults(true);
            }}
            placeholder="e.g. Mala Malatang, Angeles City"
            className="bg-zinc-800 border-zinc-700 text-white pl-9 h-10"
            autoComplete="off"
          />
          {isSearching && (
            <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-zinc-500" />
          )}
        </div>

        {/* ?? Dropdown ?? */}
        {showResults && predictions.length > 0 && (
          <div
            role="listbox"
            className="rounded-lg border border-zinc-800 bg-zinc-900 shadow-lg overflow-hidden z-50 relative"
          >
            {predictions.map((prediction) => (
              <button
                key={prediction.placeId}
                type="button"
                onClick={() => handleSelect(prediction)}
                className="flex w-full items-start gap-3 px-3 py-2 text-left transition-colors hover:bg-zinc-800 focus:bg-zinc-800 focus:outline-none"
              >
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-white">
                    {prediction.name}
                  </div>
                  {prediction.address && (
                    <div className="truncate text-xs text-zinc-400">
                      {prediction.address}
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}

        {showResults &&
          !isSearching &&
          predictions.length === 0 &&
          query.trim().length >= 2 &&
          !searchError && (
            <p className="text-xs text-zinc-500">
              No results. Try a different name or enable manual entry below.
            </p>
          )}

        {searchError && (
          <p className="text-xs text-red-400">Search error: {searchError}</p>
        )}
      </div>

      {/* ?? Google Map ?? */}
      {center && (
        <div className="overflow-hidden rounded-lg border border-zinc-800">
          {MAPS_KEY ? (
            <APIProvider apiKey={MAPS_KEY}>
              <Map
                style={{ width: "100%", height: 260 }}
                defaultCenter={center}
                center={center}
                defaultZoom={16}
                zoom={16}
                gestureHandling="cooperative"
                disableDefaultUI={false}
                colorScheme="DARK"
              >
                <Marker
                  position={center}
                  draggable
                  onDragEnd={(e) => {
                    if (e.latLng) {
                      onChange({
                        latitude: e.latLng.lat(),
                        longitude: e.latLng.lng(),
                        google_place_id: null,
                      });
                    }
                  }}
                />
              </Map>
            </APIProvider>
          ) : (
            // Fallback if NEXT_PUBLIC_GOOGLE_MAPS_KEY is not yet set in Vercel
            <div className="flex h-[260px] flex-col items-center justify-center gap-2 bg-zinc-800 text-zinc-400">
              <MapPin className="h-6 w-6 text-red-400" />
              <p className="text-sm font-medium text-white">
                {value.latitude.toFixed(5)}, {value.longitude.toFixed(5)}
              </p>
              <p className="text-xs">
                Add <code className="rounded bg-zinc-700 px-1">NEXT_PUBLIC_GOOGLE_MAPS_KEY</code> to Vercel to see the map
              </p>
            </div>
          )}
        </div>
      )}

      {/* ?? Address / City (editable after autocomplete) ?? */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label className="text-zinc-300">Address *</Label>
          <Input
            value={value.address}
            onChange={(e) => onChange({ address: e.target.value })}
            required
            placeholder="Street, building, landmark"
            className="bg-zinc-800 border-zinc-700 text-white"
          />
        </div>
        <div className="space-y-2">
          <Label className="text-zinc-300">City *</Label>
          <Input
            value={value.city}
            onChange={(e) => onChange({ city: e.target.value })}
            required
            className="bg-zinc-800 border-zinc-700 text-white"
          />
        </div>
      </div>

      {/* ?? Manual coords fallback ?? */}
      <div>
        <Button
          type="button"
          variant="link"
          onClick={() => setManualOverride((v) => !v)}
          className="h-auto p-0 text-xs text-zinc-400 hover:text-zinc-200"
        >
          {manualOverride
            ? "Hide manual coordinates"
            : "Business not on Google? Enter coordinates manually"}
        </Button>
      </div>

      {manualOverride && (
        <div className="grid gap-3 sm:grid-cols-2 rounded-lg border border-dashed border-zinc-800 p-3">
          <div className="space-y-2">
            <Label className="text-zinc-300 text-xs">Latitude</Label>
            <Input
              type="number"
              step="0.000001"
              value={value.latitude}
              onChange={(e) =>
                onChange({
                  latitude: parseFloat(e.target.value || "0"),
                  google_place_id: null,
                })
              }
              className="bg-zinc-800 border-zinc-700 text-white"
            />
          </div>
          <div className="space-y-2">
            <Label className="text-zinc-300 text-xs">Longitude</Label>
            <Input
              type="number"
              step="0.000001"
              value={value.longitude}
              onChange={(e) =>
                onChange({
                  longitude: parseFloat(e.target.value || "0"),
                  google_place_id: null,
                })
              }
              className="bg-zinc-800 border-zinc-700 text-white"
            />
          </div>
          <p className="sm:col-span-2 text-xs text-zinc-500">
            Tip: right-click your business on Google Maps -- coordinates appear at the top of the menu.
          </p>
        </div>
      )}
    </div>
  );
}

// ─── "search" mode ─────────────────────────────────────────────────────────

function PlaceSearch({
  text,
  onTextChange,
  chosen,
  onPick,
  onUnpick,
  notFoundHelp,
  biasLat,
  biasLng,
}: SearchProps) {
  const [attempt, setAttempt] = useState(0);
  const query = chosen ? "" : text;
  const canSearch = query.trim().length >= 2;
  const { predictions, showResults, isSearching, searchError } = usePlaceSearch(
    query,
    biasLat,
    biasLng,
    attempt
  );
  const searching = canSearch && isSearching;
  const found = canSearch && showResults && !searchError ? predictions : [];
  const nothingFound =
    canSearch && showResults && !isSearching && !searchError && predictions.length === 0;

  return (
    <div className="space-y-3">
      <Field label="Name of your shop">
        {(field) => (
          <Input
            {...field}
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              // Enter would mean Next. Closing the keyboard shows the list.
              e.preventDefault();
              e.currentTarget.blur();
            }}
            maxLength={100}
            autoComplete="off"
            enterKeyHint="search"
            className="h-auto min-h-14 border-zinc-500 bg-zinc-900 px-4 text-lg text-white"
          />
        )}
      </Field>

      <p role="status" className="text-base text-zinc-300">
        {searching
          ? "Looking for your shop…"
          : found.length > 0
            ? "Tap your shop:"
            : nothingFound
              ? `We did not find it. ${notFoundHelp}`
              : ""}
      </p>

      {canSearch && searchError && !isSearching && (
        <div className="space-y-3">
          <FieldError>The search is not working now. Please try again.</FieldError>
          <SecondaryButton onClick={() => setAttempt((n) => n + 1)}>Search again</SecondaryButton>
        </div>
      )}

      {chosen && (
        <div className="space-y-3">
          <BigChoice selected onSelect={() => {}} help={chosen.address}>
            {chosen.name}
          </BigChoice>
          <SecondaryButton onClick={onUnpick}>This is not my shop</SecondaryButton>
        </div>
      )}

      {found.length > 0 && (
        <ul className="space-y-3">
          {found.map((prediction) => (
            <li key={prediction.placeId}>
              <BigChoice
                selected={false}
                onSelect={() => onPick(prediction)}
                help={prediction.address}
              >
                {prediction.name}
              </BigChoice>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ─── "pin" mode ────────────────────────────────────────────────────────────

/** A location this far off (meters) must be corrected on the map. */
const ROUGH_LOCATION_M = 300;

/** Where the map looks. A new object moves the map. */
type MapView = { lat: number; lng: number; zoom: number };

// Google reports a refused key once per page load, through a global function.
let mapsKeyRefused = false;

function PinMap({ latitude, longitude, placed, onPlace, mapHelp, findText }: PinProps) {
  const [keyRefused, setKeyRefused] = useState(mapsKeyRefused);
  const [view, setView] = useState<MapView | null>(null);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [mapShown, setMapShown] = useState(false);
  // Changes when an older location answer must be ignored.
  const locateRun = useRef(0);

  const canTryMap = !!MAPS_KEY && !keyRefused;
  const validPlace = Number.isFinite(latitude) && Number.isFinite(longitude);
  const validPin = placed && validPlace;

  useEffect(() => {
    const w = window as Window & { gm_authFailure?: () => void };
    const previous = w.gm_authFailure;
    w.gm_authFailure = () => {
      mapsKeyRefused = true;
      setKeyRefused(true);
      setMapShown(false);
      previous?.();
    };
    return () => {
      w.gm_authFailure = previous;
    };
  }, []);

  useEffect(
    () => () => {
      locateRun.current++;
    },
    []
  );

  // Opens the map near the typed address. The owner still has to tap the shop.
  const lookFor = canTryMap && !placed ? findText?.trim() : undefined;
  useEffect(() => {
    if (!lookFor) return;
    const controller = new AbortController();
    const timeout = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: lookFor });
        const res = await fetch(`/v1/places/autocomplete?${params}`, { signal: controller.signal });
        if (!res.ok) return;
        const { data } = (await res.json()) as { data?: PlacePrediction[] };
        const first = data?.[0];
        if (first && !controller.signal.aborted) setView({ lat: first.lat, lng: first.lng, zoom: 15 });
      } catch {
        // Only a head start. The owner can still move the map.
      }
    }, 300);
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [lookFor]);

  function place(lat: number, lng: number) {
    locateRun.current++;
    setLocating(false);
    setMessage(null);
    onPlace({ latitude: lat, longitude: lng, google_place_id: null });
  }

  function locate() {
    const run = ++locateRun.current;
    const failed = () => {
      if (run !== locateRun.current) return;
      setLocating(false);
      setMessage({
        tone: "error",
        text: mapShown
          ? "We could not find you. Tap your shop on the map."
          : "We could not find you. Allow location for this website, then try again.",
      });
    };
    setMessage(null);
    if (!navigator.geolocation) return failed();
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (run !== locateRun.current) return;
        const { latitude: lat, longitude: lng, accuracy } = coords;
        const rough = accuracy > ROUGH_LOCATION_M;
        setView({ lat, lng, zoom: rough ? 14 : 17 });
        if (mapShown && rough) {
          setLocating(false);
          setMessage({ tone: "info", text: "This is near you, but not exact. Tap your shop on the map." });
          return;
        }
        place(lat, lng);
        setMessage({
          tone: "info",
          text: mapShown
            ? "We moved the red pin to where you are now."
            : rough
              ? "We saved where you are now, but it may not be exact. For a better result, stand outside your shop and try again."
              : "We saved where you are now as the place of your shop.",
        });
      },
      failed,
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 }
    );
  }

  const noMap = (
    <Notice tone="warning" title="The map is not working now.">
      <p>
        {validPin
          ? "We already have the place of your shop. You can go on."
          : "Go to your shop, then tap the button below."}
      </p>
    </Notice>
  );

  return (
    <div className="space-y-3">
      {mapShown && <p className="text-base text-zinc-200">{mapHelp}</p>}
      {canTryMap ? (
        <APIProvider apiKey={MAPS_KEY}>
          <MapArea fallback={noMap} onShown={setMapShown}>
            <Map
              style={{ width: "100%", height: "100%" }}
              defaultCenter={validPlace ? { lat: latitude, lng: longitude } : { lat: 15.143, lng: 120.586 }}
              defaultZoom={validPin ? 17 : 13}
              // One finger moves the map. The page scrolls from outside it.
              gestureHandling="greedy"
              disableDefaultUI
              zoomControl
              clickableIcons={false}
              colorScheme="LIGHT"
              onClick={(e) => {
                if (e.detail.latLng) place(e.detail.latLng.lat, e.detail.latLng.lng);
              }}
            >
              <MoveMap view={view} />
              {validPin && (
                <Marker
                  position={{ lat: latitude, lng: longitude }}
                  draggable
                  onDragEnd={(e) => {
                    if (e.latLng) place(e.latLng.lat(), e.latLng.lng());
                  }}
                />
              )}
            </Map>
          </MapArea>
        </APIProvider>
      ) : (
        noMap
      )}

      <SecondaryButton onClick={locate} pending={locating} pendingLabel="Finding you…">
        <LocateFixed className="size-6 shrink-0" aria-hidden />
        I am at my shop now. Use my location
      </SecondaryButton>

      {message?.tone === "error" ? (
        <FieldError>{message.text}</FieldError>
      ) : (
        <p role="status" className="text-base text-zinc-100">
          {message?.text}
        </p>
      )}
      {message?.tone === "error" && !mapShown && <SecondaryLink href="/help">Get help</SecondaryLink>}
    </div>
  );
}

/** The map, or `fallback` when Google Maps fails or takes too long to load. */
function MapArea({
  fallback,
  onShown,
  children,
}: {
  fallback: React.ReactNode;
  onShown: (shown: boolean) => void;
  children: React.ReactNode;
}) {
  const status = useApiLoadingStatus();
  const [slow, setSlow] = useState(false);
  const loaded = status === "LOADED";

  useEffect(() => {
    onShown(loaded);
  }, [loaded, onShown]);

  useEffect(() => {
    if (loaded) return;
    const timeout = setTimeout(() => setSlow(true), 10_000);
    return () => clearTimeout(timeout);
  }, [loaded]);

  if (status === "FAILED" || status === "AUTH_FAILURE" || (slow && !loaded)) return fallback;
  return (
    <div className="h-[min(24rem,55dvh)] min-h-64 overflow-hidden rounded-xl border-2 border-zinc-500 bg-zinc-800">
      {loaded ? (
        children
      ) : (
        <p role="status" className="flex h-full items-center justify-center gap-3 text-lg text-zinc-200">
          <Loader2 className="size-6 animate-spin" aria-hidden />
          Loading the map…
        </p>
      )}
    </div>
  );
}

/** Moves the map only when `view` is a new place, so the owner can move it too. */
function MoveMap({ view }: { view: MapView | null }) {
  const map = useMap();
  useEffect(() => {
    if (!map || !view) return;
    map.setCenter({ lat: view.lat, lng: view.lng });
    map.setZoom(view.zoom);
  }, [map, view]);
  return null;
}
