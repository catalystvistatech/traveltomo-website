"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  listTravelChallenges,
  createTravelChallenge,
  updateTravelChallenge,
  deleteTravelChallenge,
  restoreTravelChallenge,
  purgeTravelChallenge,
  listDeletedTravelChallenges,
  saveQuestAsTemplate,
  listQuestTemplates,
  createQuestFromTemplate,
  deleteQuestTemplate,
  listMerchantBusinesses,
  listMerchantLibraryRewards,
} from "@/lib/actions/travelChallenges";
import {
  FieldError,
  MoreOptions,
  Notice,
  PrimaryButton,
  PrimaryLink,
  SecondaryButton,
  tryAction,
} from "@/components/dashboard/merchant-ui";
import { PageSkeleton } from "@/components/dashboard/page-skeleton";
import { manilaToday } from "@/lib/quest-window";
import { TRAVEL_CHALLENGE_STOP_COUNT } from "@/lib/validations/marketplace";
import {
  FormHeading,
  inThirtyDays,
  LONG_TOAST,
  plural,
  QuestCard,
  QuestForm,
  questValues,
  readErrors,
  useAsk,
  type Rec,
  type SavedPrize,
  type Shop,
} from "./quest-card";

const LIST = "/admin/travel-challenges";

type Lists = {
  quests: Rec[];
  shops: Shop[];
  savedPrizes: SavedPrize[];
  trash: Rec[];
  copies: Rec[];
};

function loadLists(): Promise<Lists | { error: string }> {
  return tryAction(async () => {
    const [quests, shops, savedPrizes, trash, copies] = await Promise.all([
      listTravelChallenges(),
      listMerchantBusinesses(),
      listMerchantLibraryRewards(),
      listDeletedTravelChallenges(),
      listQuestTemplates(),
    ]);
    return { quests, shops, savedPrizes, trash, copies };
  });
}

export default function TravelChallengesPage() {
  return (
    <Suspense fallback={<PageSkeleton variant="list" />}>
      <Quests />
    </Suspense>
  );
}

function Quests() {
  const router = useRouter();
  // "Make a quest" links here with ?advanced=1 when there are too few places
  // near the shop to choose from.
  const longForm = useSearchParams().get("advanced") === "1";
  const [lists, setLists] = useState<Lists | { error: string } | null>(null);
  const { ask, dialog } = useAsk();

  useEffect(() => {
    let open = true;
    loadLists().then((r) => {
      if (open) setLists(r);
    });
    return () => {
      open = false;
    };
  }, []);

  /** Loads again without hiding the page. */
  async function reload() {
    const r = await loadLists();
    if ("error" in r) toast.error(r.error, LONG_TOAST);
    else setLists(r);
  }

  if (!lists) return <PageSkeleton variant="list" />;

  if ("error" in lists) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Notice tone="error">{lists.error}</Notice>
        <PrimaryButton
          onClick={() => {
            setLists(null);
            loadLists().then(setLists);
          }}
        >
          Try again
        </PrimaryButton>
      </div>
    );
  }

  const { quests, shops, savedPrizes, trash, copies } = lists;

  if (longForm) {
    const approved = shops.filter((shop) => shop.verification_status === "approved");
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="space-y-2">
          <FormHeading>Make a quest and add the places yourself</FormHeading>
          <p className="text-base text-zinc-300">
            First, tell us about the quest. Next, you will add {TRAVEL_CHALLENGE_STOP_COUNT} places.
          </p>
        </div>
        <QuestForm
          initial={{
            ...questValues({}),
            business_id: approved[0]?.id ?? "",
            date_range_start: manilaToday(),
            date_range_end: inThirtyDays(),
          }}
          shops={approved}
          savedPrizes={savedPrizes}
          saveLabel="Next: add the places"
          onCancel={() => {
            router.push(LIST);
            // A try that lost its connection may have been saved.
            reload();
          }}
          onSave={async (payload, newId) => {
            const r = await createTravelChallenge(payload, newId);
            if ("error" in r) return { error: r.error };
            if (r.alreadySaved) {
              // An earlier try was saved. Its answers may have changed since.
              const again = await updateTravelChallenge(r.id, { ...payload, big_reward_save_to_library: false });
              if ("error" in again) return { error: again.error };
            }
            // Straight to the places: a quest cannot start without them.
            router.push(`${LIST}/${r.id}`);
            return { success: true };
          }}
        />
      </div>
    );
  }

  function askToTrash(id: string, title: string) {
    ask({
      title: "Move this quest to the Trash?",
      description: `Travelers will not see "${title}" anymore. You can put it back within 30 days.`,
      confirmLabel: "Yes, move to Trash",
      run: async () => {
        const r = await deleteTravelChallenge(id);
        if ("error" in r) return r.error;
        toast.success("Moved to the Trash. To put it back, open More options below.", LONG_TOAST);
        await reload();
      },
    });
  }

  function askToPurge(id: string, title: string) {
    ask({
      title: "Delete this quest forever?",
      description: `"${title}" will be gone. You cannot get it back.`,
      confirmLabel: "Yes, delete forever",
      run: async () => {
        const r = await purgeTravelChallenge(id);
        if ("error" in r) return r.error;
        toast.success("Deleted forever.", LONG_TOAST);
        await reload();
      },
    });
  }

  function askToDeleteCopy(id: string, title: string) {
    ask({
      title: "Delete this saved quest?",
      description: `The saved copy of "${title}" will be gone. You cannot get it back.`,
      confirmLabel: "Yes, delete it",
      run: async () => {
        const r = await deleteQuestTemplate(id);
        if ("error" in r) return r.error;
        toast.success("Saved quest deleted.", LONG_TOAST);
        await reload();
      },
    });
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-white sm:text-3xl">Quests</h1>
        <p className="text-base text-zinc-300">
          Travelers use the TravelTomo app to visit {TRAVEL_CHALLENGE_STOP_COUNT} places near you.
          Then they come to your shop for their prizes.
        </p>
      </div>

      {quests.length === 0 ? (
        <div className="space-y-4 rounded-xl border border-zinc-600 bg-zinc-900 p-5">
          <p className="text-lg font-semibold text-white">You have no quests yet.</p>
          <PrimaryLink href={`${LIST}/new`}>Make your first quest</PrimaryLink>
        </div>
      ) : (
        <>
          <PrimaryLink href={`${LIST}/new`}>Make a quest</PrimaryLink>
          <div className="space-y-4">
            {quests.map((quest) => (
              <QuestCard
                key={quest.id as string}
                rec={quest}
                onSaveCopy={async () => {
                  const r = await tryAction(() => saveQuestAsTemplate(quest.id as string));
                  if ("error" in r) return r.error;
                  await reload();
                }}
                onTrash={() => askToTrash(quest.id as string, quest.title as string)}
              />
            ))}
          </div>
        </>
      )}

      <MoreOptions>
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-white">Add the places yourself</h2>
          <p className="text-base text-zinc-300">
            Use this if you want places that are not in our list. It takes longer.
          </p>
          <SecondaryButton onClick={() => router.push(`${LIST}?advanced=1`)}>
            Make a quest this way
          </SecondaryButton>
        </section>

        {copies.length > 0 && (
          <section className="space-y-3 border-t border-zinc-700 pt-4">
            <h2 className="text-lg font-semibold text-white">Saved quests</h2>
            <ul className="space-y-3">
              {copies.map((copy) => (
                <OldQuest
                  key={copy.id as string}
                  title={copy.title as string}
                  detail={plural((copy.stop_count as number | null) ?? 0, "place")}
                  action="Use again"
                  onAction={async () => {
                    const r = await tryAction(() => createQuestFromTemplate(copy.id as string));
                    if ("error" in r) return Object.values(readErrors(r.error))[0];
                    router.push(`${LIST}/${r.id}`);
                  }}
                  remove="Delete"
                  onRemove={() => askToDeleteCopy(copy.id as string, copy.title as string)}
                />
              ))}
            </ul>
          </section>
        )}

        {trash.length > 0 && (
          <section className="space-y-3 border-t border-zinc-700 pt-4">
            <h2 className="text-lg font-semibold text-white">Trash</h2>
            <p className="text-base text-zinc-300">You can put a quest back within 30 days.</p>
            <ul className="space-y-3">
              {trash.map((quest) => (
                <OldQuest
                  key={quest.id as string}
                  title={quest.title as string}
                  detail={
                    quest.deleted_at
                      ? `Moved here on ${new Date(quest.deleted_at as string).toLocaleDateString("en-PH", {
                          month: "long",
                          day: "numeric",
                          year: "numeric",
                          timeZone: "Asia/Manila",
                        })}`
                      : undefined
                  }
                  action="Put it back"
                  onAction={async () => {
                    const r = await tryAction(() => restoreTravelChallenge(quest.id as string));
                    if ("error" in r) return r.error;
                    toast.success("The quest is back in your list. It is not on yet.", LONG_TOAST);
                    await reload();
                  }}
                  remove="Delete forever"
                  onRemove={() => askToPurge(quest.id as string, quest.title as string)}
                />
              ))}
            </ul>
          </section>
        )}
      </MoreOptions>

      {dialog}
    </div>
  );
}

/** A saved copy or a quest in the Trash, with its two buttons. */
function OldQuest({
  title,
  detail,
  action,
  onAction,
  remove,
  onRemove,
}: {
  title: string;
  detail?: string;
  action: string;
  /** Returns a sentence if it did not work. */
  onAction: () => Promise<string | undefined>;
  remove: string;
  onRemove: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <li className="space-y-3 rounded-xl border border-zinc-700 bg-zinc-900 p-4">
      <div>
        <p className="text-base font-semibold break-words text-white">{title}</p>
        {detail && <p className="text-base text-zinc-300">{detail}</p>}
      </div>
      <FieldError>{error}</FieldError>
      <div className="grid gap-3 sm:grid-cols-2">
        <SecondaryButton
          pending={busy}
          aria-label={busy ? undefined : `${action}: ${title}`}
          onClick={async () => {
            setBusy(true);
            setError(await onAction());
            setBusy(false);
          }}
        >
          {action}
        </SecondaryButton>
        <SecondaryButton disabled={busy} aria-label={`${remove}: ${title}`} onClick={onRemove}>
          {remove}
        </SecondaryButton>
      </div>
    </li>
  );
}
