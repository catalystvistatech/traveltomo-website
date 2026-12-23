"use client";

// Photo for the quest card in the app: one of the chosen places, the owner's
// own photo, or none.

import { useRef, useState } from "react";
import { Check } from "lucide-react";
import { FieldError, SecondaryButton, tryAction } from "@/components/dashboard/merchant-ui";
import { uploadTravelChallengeCover } from "@/lib/actions/travelChallenges";
import { PHOTO_ERROR, shrinkImage } from "@/lib/shrink-image";
import { photoPlace, type Answers } from "./answers";

export function QuestPhoto({
  answers,
  disabled,
  uploading,
  onUploading,
  onChange,
}: {
  answers: Answers;
  disabled: boolean;
  uploading: boolean;
  onUploading: (uploading: boolean) => void;
  onChange: (patch: Partial<Answers>) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const withPhoto = answers.places.filter((p) => p.imageUrl);
  const fromPlace = photoPlace(answers)?.id;

  function choose(patch: Partial<Answers>) {
    setError(null);
    onChange(patch);
  }

  async function upload(file: File) {
    setError(null);
    onUploading(true);
    try {
      const form = new FormData();
      form.append("file", await shrinkImage(file));
      const result = await tryAction(() => uploadTravelChallengeCover(form));
      if ("url" in result && result.url) onChange({ photo: "upload", uploadedUrl: result.url });
      else setError(("error" in result && result.error) || "Your photo was not sent. Please try again.");
    } catch {
      setError(PHOTO_ERROR);
    } finally {
      onUploading(false);
    }
  }

  return (
    <div role="group" aria-label="Quest photo" className="space-y-3">
      <div>
        <p className="text-base font-semibold text-white">Quest photo</p>
        <p className="text-base text-zinc-300">Travelers see this photo in the app.</p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {withPhoto.map((p) => (
          <PhotoChoice
            key={p.id}
            src={p.imageUrl as string}
            label={p.name}
            selected={p.id === fromPlace}
            disabled={disabled || uploading}
            onSelect={() => choose({ photo: p.id })}
          />
        ))}
        {answers.uploadedUrl && (
          <PhotoChoice
            src={answers.uploadedUrl}
            label="Your photo"
            selected={answers.photo === "upload"}
            disabled={disabled || uploading}
            onSelect={() => choose({ photo: "upload" })}
          />
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        aria-label="Photo from your phone or computer"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Lets the same photo be chosen again after a failed try.
          e.target.value = "";
          if (file) void upload(file);
        }}
      />
      <SecondaryButton
        onClick={() => inputRef.current?.click()}
        disabled={disabled}
        pending={uploading}
        pendingLabel="Sending your photo…"
      >
        Use my own photo
      </SecondaryButton>
      <FieldError>{error}</FieldError>
      <SecondaryButton
        onClick={() => choose({ photo: "none" })}
        disabled={disabled || uploading}
        aria-pressed={answers.photo === "none"}
      >
        {answers.photo === "none" && <Check className="size-6 text-green-400" aria-hidden />}
        {answers.photo === "none" ? "No photo. Chosen" : "Use no photo"}
      </SecondaryButton>
    </div>
  );
}

function PhotoChoice({
  src,
  label,
  selected,
  disabled,
  onSelect,
}: {
  src: string;
  label: string;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onSelect}
      className={`flex min-w-0 flex-col overflow-hidden rounded-xl border-2 text-left disabled:opacity-50 ${
        selected ? "border-red-500 bg-red-600/20" : "border-zinc-600 bg-zinc-900"
      }`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" loading="lazy" className="aspect-[4/3] w-full bg-zinc-800 object-cover" />
      <span className="block p-2 text-base text-white">
        <span className="line-clamp-2 break-words">{label}</span>
        {selected && (
          <span className="flex items-center gap-1 font-semibold">
            <Check className="size-5 text-green-400" aria-hidden /> Chosen
          </span>
        )}
      </span>
    </button>
  );
}
