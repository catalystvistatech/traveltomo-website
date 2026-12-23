"use client";

import { useRef, useState } from "react";
import { Gift, PawPrint, RotateCcw, Sparkles, Stamp } from "lucide-react";

const STAMP_ANGLES = [-6, 4, -3, 6, -5, 3, -4, 5, -2, 4];

export interface StampCard3DProps {
  title: string;
  businessName?: string | null;
  stampsRequired: number;
  filledStamps?: number;
  rewardTitle: string;
  welcomeBonus?: number;
  stampMethod?: "staff_pin" | "self_scan";
  /** Pill text instead of the app's "Staff code" / "Self-scan" wording. */
  methodLabel?: string;
  rewardValidDays?: number | null;
  ended?: boolean;
  /** Pill text when `ended`: a paused card is not running but hasn't ended. */
  endedLabel?: string;
  compact?: boolean;
  /** Slot index that just got stamped so it plays the 3D stamp-slam animation. */
  justStampedIndex?: number | null;
}

/**
 * Interactive 3D loyalty stamp card matching the iOS `StampCard3DView` aesthetic:
 * obsidian-to-crimson metallic surface, pointer-driven 3D tilt + specular sheen,
 * recessed debossed sockets, and raised 3D crimson/gold-beveled TravelTomo seals.
 */
export function StampCard3D({
  title,
  businessName,
  stampsRequired,
  filledStamps = 0,
  rewardTitle,
  welcomeBonus = 0,
  stampMethod = "staff_pin",
  methodLabel,
  rewardValidDays = null,
  ended = false,
  endedLabel = "Ended",
  compact = false,
  justStampedIndex = null,
}: StampCard3DProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 30, active: false });

  const total = Math.max(2, Math.min(20, Math.round(stampsRequired || 6)));
  const filled = Math.max(0, Math.min(total, filledStamps));
  const isComplete = filled >= total;

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const el = cardRef.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = el.getBoundingClientRect();
    const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    // Tilt gently away/toward pointer for natural physical card weight.
    const ry = (px - 0.5) * 18;
    const rx = (0.5 - py) * 14;
    setTilt({ rx, ry, gx: px * 100, gy: py * 100, active: true });
  }

  function handlePointerLeave() {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 30, active: false });
  }

  const cols = total <= 4 ? total : total <= 8 ? 4 : 5;

  return (
    <div
      className="select-none"
      style={{ perspective: "1100px" }}
      role="img"
      aria-label={`${title.trim() || "Stamp card"}: ${filled} of ${total} stamps`}
    >
      <div
        ref={cardRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        style={{
          transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(${tilt.active ? 1.015 : 1})`,
          transformStyle: "preserve-3d",
          transition: tilt.active
            ? "transform 80ms ease-out"
            : "transform 480ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
        className={`relative overflow-hidden rounded-2xl border-t border-l border-white/20 border-b border-r border-black/80 bg-gradient-to-br from-[#2a1015] via-[#141216] to-[#09090b] shadow-[0_24px_48px_-14px_rgba(0,0,0,0.85),0_8px_20px_-6px_rgba(209,45,52,0.28)] ${
          compact ? "p-4" : "p-5"
        }`}
      >
        {/* Ambient crimson corner glow + card surface micro-grid */}
        <div
          aria-hidden
          className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-[#D12D34]/25 blur-2xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-14 -left-10 h-36 w-36 rounded-full bg-[#FCA581]/10 blur-2xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, white 1px, transparent 0)",
            backgroundSize: "14px 14px",
          }}
        />

        {/* Pointer-tracking 3D specular glare */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: tilt.active ? 1 : 0.45,
            background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.18) 0%, rgba(252,165,129,0.06) 28%, transparent 62%)`,
          }}
        />

        {/* Header (floats slightly above card face) */}
        <div
          className="relative flex items-start justify-between gap-3"
          style={{ transform: "translateZ(18px)" }}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-md bg-[#D12D34] text-[9px] font-black text-white shadow-sm">
                T
              </span>
              <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-[#FCA581]">
                {businessName?.trim() || "Your Business"}
              </p>
            </div>
            <p
              className={`mt-1 line-clamp-2 text-left font-bold text-white ${
                compact ? "text-sm" : "text-base"
              }`}
            >
              {title.trim() || "Your Stamp Card"}
            </p>
          </div>

          <div className="shrink-0 rounded-full border border-white/15 bg-black/50 px-2.5 py-1 text-xs font-bold tabular-nums text-white shadow-inner backdrop-blur-sm">
            <span className="text-[#FCA581]">{filled}</span>
            <span className="text-zinc-500">/{total}</span>
          </div>
        </div>

        {/* 3D Stamp Grid */}
        <div
          className={`relative grid justify-items-center ${
            compact ? "my-3.5 gap-2" : "my-5 gap-2.5"
          }`}
          style={{
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            transform: "translateZ(26px)",
          }}
        >
          {Array.from({ length: total }).map((_, idx) => {
            const isFilled = idx < filled;
            const isNew = justStampedIndex === idx;
            const angle = STAMP_ANGLES[idx % STAMP_ANGLES.length];
            const isLargeGrid = total > 10;
            const sizeClass = compact || isLargeGrid ? "h-8 w-8" : "h-10 w-10";

            return (
              <div
                key={idx}
                className={`relative flex items-center justify-center rounded-full ${sizeClass}`}
                style={isFilled ? { transform: `rotate(${angle}deg)` } : undefined}
              >
                {isFilled ? (
                  <div
                    className={`relative flex h-full w-full items-center justify-center rounded-full transition-all duration-300 ${
                      isNew ? "animate-[stampSlam_360ms_cubic-bezier(0.22,1.28,0.36,1)] motion-reduce:animate-none" : ""
                    }`}
                    style={{
                      background:
                        "linear-gradient(145deg, #FCA581 0%, #D12D34 38%, #7F151B 100%)",
                      boxShadow:
                        "0 6px 12px -2px rgba(0,0,0,0.8), 0 2px 6px rgba(209,45,52,0.45), inset 0 1px 1px rgba(255,255,255,0.45), inset 0 -2px 3px rgba(0,0,0,0.45)",
                    }}
                  >
                    {/* Gloss dome highlight */}
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-[2px] rounded-full"
                      style={{
                        background:
                          "radial-gradient(circle at 32% 24%, rgba(255,255,255,0.38) 0%, transparent 56%)",
                      }}
                    />
                    {/* Inner dashed wax-seal ring */}
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-[3px] rounded-full border border-dashed border-white/40"
                    />
                    <PawPrint
                      className={`relative text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)] ${
                        compact || isLargeGrid ? "h-3.5 w-3.5" : "h-4 w-4"
                      }`}
                    />
                  </div>
                ) : (
                  <div
                    className="flex h-full w-full items-center justify-center rounded-full border border-dashed border-white/15 bg-black/55"
                    style={{
                      boxShadow:
                        "inset 0 3px 6px rgba(0,0,0,0.85), inset 0 -1px 1px rgba(255,255,255,0.08)",
                    }}
                  >
                    <span className="text-[10px] font-semibold text-white/20">
                      {idx + 1}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Perforated ticket divider */}
        <div
          aria-hidden
          className="relative my-2.5 flex items-center"
          style={{ transform: "translateZ(12px)" }}
        >
          <span className="-ml-7 h-4 w-4 rounded-full bg-zinc-950/90 shadow-inner" />
          <div className="mx-1.5 flex-1 border-t border-dashed border-white/15" />
          <span className="-mr-7 h-4 w-4 rounded-full bg-zinc-950/90 shadow-inner" />
        </div>

        {/* Reward footer */}
        <div
          className="relative flex flex-wrap items-center justify-between gap-2"
          style={{ transform: "translateZ(20px)" }}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
                isComplete
                  ? "bg-amber-400 text-zinc-950 shadow-[0_0_12px_rgba(251,191,36,0.5)]"
                  : "bg-[#D12D34]/25 text-[#FCA581]"
              }`}
            >
              {isComplete ? <Sparkles className="h-3.5 w-3.5" /> : <Gift className="h-3.5 w-3.5" />}
            </span>
            <div className="min-w-0 text-left">
              <p className="text-[10px] font-medium uppercase tracking-wide text-zinc-400">
                {isComplete ? "Freebie unlocked" : `Collect ${total} to win`}
              </p>
              <p className="line-clamp-2 text-xs font-bold text-white">
                {rewardTitle.trim() || "Your freebie"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {welcomeBonus > 0 && !ended && (
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                +{welcomeBonus} bonus
              </span>
            )}
            <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-zinc-300">
              {ended
                ? endedLabel
                : (methodLabel ?? (stampMethod === "staff_pin" ? "Staff code" : "Self-scan"))}
              {rewardValidDays && !ended ? ` · ${rewardValidDays}d` : ""}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Phone-framed interactive preview for the merchant Stamp Cards builder,
 * matching `QuestAppPreview`. Merchants can tilt the 3D card and click
 * "Preview stamp" to watch the 3D stamp slam animation live.
 */
export function StampCardAppPreview(
  props: Omit<StampCard3DProps, "filledStamps" | "justStampedIndex"> & {
    hint?: string;
  }
) {
  const { hint, ...card } = props;
  const total = Math.max(2, Math.min(20, Math.round(card.stampsRequired || 6)));
  const baseline = Math.min(total, Math.max(0, card.welcomeBonus ?? 0));
  // Stamps added by tapping, on top of the bonus, so changing the bonus or the
  // card size in the form keeps the preview right.
  const [addedStamps, setAddedStamps] = useState(0);
  const [justStamped, setJustStamped] = useState<number | null>(null);
  const effectiveStamps = Math.min(total, baseline + addedStamps);

  function handleStampOnce() {
    if (effectiveStamps >= total) {
      setAddedStamps(0);
      setJustStamped(null);
      return;
    }
    setAddedStamps(effectiveStamps - baseline + 1);
    setJustStamped(effectiveStamps);
  }

  return (
    <div className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
        How it looks in the app
      </p>
      <div className="mx-auto w-full max-w-[380px] rounded-[28px] border border-zinc-800 bg-black p-3.5 shadow-2xl">
        <div className="flex items-center justify-between px-1 pb-2.5">
          <p className="text-sm font-semibold text-white">Your stamp cards</p>
          <span className="text-[11px] text-zinc-500">3D preview</span>
        </div>

        <StampCard3D
          {...card}
          filledStamps={effectiveStamps}
          justStampedIndex={justStamped}
        />

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={handleStampOnce}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#D12D34] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#b8232a] active:scale-[0.98]"
          >
            <Stamp className="h-3.5 w-3.5" />
            {effectiveStamps >= total ? "Card full — tap to replay" : "Preview stamp (+1)"}
          </button>
          <button
            type="button"
            onClick={() => {
              setAddedStamps(0);
              setJustStamped(null);
            }}
            title="Reset stamps"
            aria-label="Reset stamps"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-700 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      {hint && <p className="text-center text-xs text-zinc-500">{hint}</p>}
    </div>
  );
}
