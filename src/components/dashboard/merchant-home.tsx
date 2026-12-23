import { ChevronRight, ScanLine, Stamp, Store, Trophy } from "lucide-react";
import Link from "next/link";
import { PrimaryLink, SecondaryLink } from "@/components/dashboard/merchant-ui";
import type { UserProfile } from "@/lib/actions/auth";
import { countVisitsToApprove } from "@/lib/actions/redeemCode";
import { getRecommendationStatus, type RecommendationStatus } from "@/lib/actions/status";

type Step = {
  title: string;
  text?: string;
  button?: { label: string; href: string };
  /** Nothing to do: the button only shows more. */
  waiting?: boolean;
};

const GET_HELP = { label: "Get help", href: "/help" };

/** What to show at the top of Home, the most important first. */
function nextSteps(
  account: UserProfile["merchant_request_status"],
  status: RecommendationStatus,
  visits: number
): Step[] {
  const todo: Step[] = [];

  // First, also while a shop is being checked: travelers wait for their prizes.
  if (visits > 0) {
    todo.push({
      title: visits === 1 ? "1 visit is waiting for your answer." : `${visits} visits are waiting for your answer.`,
      button: { label: "Check visits", href: "/admin/completions" },
    });
  }

  if (account !== "approved") {
    if (account === "pending") {
      const later = "Come back to this page to see the answer. Next, you will add your shop.";
      return [
        ...todo,
        {
          title: "We are checking your account.",
          text: todo.length > 0 ? later : `You do not need to do anything now. ${later}`,
          waiting: true,
        },
      ];
    }
    return [...todo, { title: "Your account is not active.", text: "Please ask us for help.", button: GET_HELP }];
  }

  const { otherRejectedShop } = status;
  if (otherRejectedShop) {
    todo.push({
      title: `Please fix the details of ${otherRejectedShop.name}.`,
      text: otherRejectedShop.notes ?? undefined,
      button: { label: "Fix my shop", href: "/admin/business" },
    });
  }

  const shop = shopStep(status, todo.length > 0);
  if (shop) return [...todo, shop];
  return todo.length > 0 ? todo : [runningStep(status)];
}

/** What to do about a shop that is not approved yet. */
function shopStep(status: RecommendationStatus, otherWork: boolean): Step | null {
  switch (status.businessVerificationStatus) {
    case null:
      return {
        title: "Add your shop.",
        text: "It is 5 short questions.",
        button: { label: "Add my shop", href: "/admin/business" },
      };
    case "unsubmitted":
      return {
        title: "Your shop is not sent yet.",
        button: { label: "Finish my shop", href: "/admin/business" },
      };
    case "pending":
      return {
        title: "We are checking your shop.",
        text: otherWork ? undefined : "You do not need to do anything now.",
        button: { label: "See my shop", href: "/admin/business" },
        waiting: true,
      };
    case "rejected":
      return {
        title: "Please fix your shop details.",
        text: status.verificationNotes ?? undefined,
        button: { label: "Fix my shop", href: "/admin/business" },
      };
    case "suspended":
      return { title: "Your shop is paused by TravelTomo.", button: GET_HELP };
    default:
      return null;
  }
}

/** "Ready" only when customers or travelers can really use something now. */
function runningStep(status: RecommendationStatus): Step {
  if (status.runningStampCards > 0 || status.liveTravelChallenges > 0) {
    return { title: "Everything is ready.", waiting: true };
  }
  if (status.endedQuestId) {
    return {
      title: "Your quest has ended.",
      text: "Travelers cannot see it now.",
      button: { label: "Run it again", href: `/admin/travel-challenges/${status.endedQuestId}` },
    };
  }
  if (status.unfinishedQuestId) {
    return {
      title: "Your quest is not finished.",
      text: "Travelers cannot see it yet.",
      button: { label: "Finish my quest", href: `/admin/travel-challenges/${status.unfinishedQuestId}` },
    };
  }
  if (status.stampCardCount > 0) {
    return {
      title: "Your stamp card is not on.",
      text: "Customers cannot get stamps now.",
      button: { label: "See my stamp cards", href: "/admin/stamp-cards" },
    };
  }
  return {
    title: "Make your first stamp card.",
    text: "Customers collect stamps and get a free gift.",
    button: { label: "Make a stamp card", href: "/admin/stamp-cards/new" },
  };
}

const MAIN_TASKS = [
  {
    title: "Give stamps and prizes",
    text: "Use this at the cashier",
    href: "/admin/counter",
    icon: ScanLine,
  },
  {
    title: "My stamp cards",
    text: "Customers come back for a free gift",
    href: "/admin/stamp-cards",
    icon: Stamp,
  },
  {
    title: "My quests",
    text: "Travelers visit 6 places, then come to your shop",
    href: "/admin/travel-challenges",
    icon: Trophy,
  },
  {
    title: "My shop",
    text: "Name, place and opening hours",
    href: "/admin/business",
    icon: Store,
  },
];

/** Home for shop owners: what to do now, then four large buttons. */
export async function MerchantHome({ user }: { user: UserProfile }) {
  // No fallback values on purpose. A failed load must show "try again", not
  // tell an owner who has a shop to add one.
  const [status, visits] = await Promise.all([getRecommendationStatus(), countVisitsToApprove()]);
  const steps = nextSteps(user.merchant_request_status, status, visits);
  const showTasks = status.businessVerified || status.stampCardCount > 0 || status.questCount > 0;

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <h1 className="text-3xl font-bold break-words text-white">
        {user.display_name ? `Hello, ${user.display_name}` : "Hello"}
      </h1>

      {steps.map((step, i) => (
        <StepCard key={step.title} step={step} first={i === 0} />
      ))}

      {showTasks && (
        <nav aria-label="Main tasks" className="grid gap-3 sm:grid-cols-2">
          {MAIN_TASKS.map(({ title, text, href, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="flex min-h-20 items-center gap-4 rounded-2xl border border-zinc-600 bg-zinc-900 p-4 text-white transition-colors hover:bg-zinc-800"
            >
              <Icon className="size-8 shrink-0 text-red-400" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-semibold break-words">{title}</span>
                <span className="block text-base break-words text-zinc-300">{text}</span>
              </span>
              <ChevronRight className="size-6 shrink-0 text-zinc-400" aria-hidden />
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}

function StepCard({ step, first }: { step: Step; first: boolean }) {
  const { title, text, button, waiting } = step;
  return (
    <section
      className={`space-y-4 rounded-2xl border-2 p-5 ${
        waiting ? "border-zinc-600 bg-zinc-900" : "border-red-500 bg-red-950/30"
      }`}
    >
      <div className="space-y-2">
        {!waiting && <p className="text-base font-semibold text-red-300">{first ? "Do this now" : "Then do this"}</p>}
        <h2 className="text-2xl leading-tight font-bold break-words text-white">{title}</h2>
        {text && <p className="text-base break-words whitespace-pre-line text-zinc-200">{text}</p>}
      </div>
      {button &&
        (waiting ? (
          <SecondaryLink href={button.href}>{button.label}</SecondaryLink>
        ) : (
          <PrimaryLink href={button.href}>{button.label}</PrimaryLink>
        ))}
    </section>
  );
}
