"use client";

// Shared parts for the simple shop-owner screens. Sizes and colors are raised
// for merchants by app/admin/(dashboard)/merchant-ui.css; these parts also work
// without it (staff use the same creation screens).

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import {
  unstable_isUnrecognizedActionError,
  unstable_rethrow,
  usePathname,
  useRouter,
  useSearchParams,
} from "next/navigation";
import { AlertTriangle, Check, CheckCircle2, ChevronDown, Info, Loader2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

// ─── Talking to the server ─────────────────────────────────────────────────

/** The request or its answer was lost. */
export const NO_CONNECTION = "No connection. Please try again.";
/** The server failed before it could answer. */
export const SOMETHING_WRONG = "Something went wrong. Please try again.";
/** TravelTomo was updated while this page was open. Nothing was saved. */
export const PAGE_IS_OLD = "This page is old. Please open it again.";

/** Puts a thrown error in plain words. */
function explainFailure(error: unknown): string {
  // Redirects are thrown too, and Next.js must receive them.
  unstable_rethrow(error);
  if (unstable_isUnrecognizedActionError(error)) return PAGE_IS_OLD;
  // Browsers throw a TypeError when fetch fails. React says "Connection
  // closed." when the answer stops halfway.
  const lost =
    !navigator.onLine ||
    error instanceof TypeError ||
    (error instanceof Error && error.message === "Connection closed.");
  if (lost) return NO_CONNECTION;
  console.error("request failed", error);
  return SOMETHING_WRONG;
}

/**
 * Runs a server action. If it fails, returns `{ error }` with one of the three
 * sentences above instead of throwing, so the screen and the owner's answers
 * stay. Before sending the same thing again, check `maybeSaved(error)`.
 */
export async function tryAction<T>(action: () => Promise<T>): Promise<T | { error: string }> {
  try {
    return await action();
  } catch (error) {
    return { error: explainFailure(error) };
  }
}

/** True when `tryAction` cannot know if the server saved the change. */
export function maybeSaved(error: unknown): boolean {
  return error === NO_CONNECTION || error === SOMETHING_WRONG;
}

// ─── Buttons ───────────────────────────────────────────────────────────────

const BIG = "h-auto min-h-14 w-full gap-2 px-5 py-3 text-center text-lg font-semibold whitespace-normal";
const PRIMARY = cn(BIG, "bg-red-600 text-white hover:bg-red-700 [a]:hover:bg-red-700");
const SECONDARY = cn(
  BIG,
  "border-zinc-500 bg-zinc-900 text-white hover:bg-zinc-800 hover:text-white dark:border-zinc-500 dark:bg-zinc-900 dark:hover:bg-zinc-800"
);

type BigButtonProps = Omit<React.ComponentProps<typeof Button>, "variant" | "size" | "className"> & {
  className?: string;
  /** Turns the button off and shows `pendingLabel` while the server works. */
  pending?: boolean;
  pendingLabel?: string;
};

function BigButton({
  look,
  pending = false,
  pendingLabel = "Please wait…",
  disabled,
  className,
  children,
  ...props
}: BigButtonProps & { look: "primary" | "secondary" }) {
  return (
    <Button
      type="button"
      variant={look === "primary" ? "default" : "outline"}
      disabled={disabled || pending}
      // Keeps the keyboard and screen reader in place while waiting.
      focusableWhenDisabled={pending}
      className={cn(look === "primary" ? PRIMARY : SECONDARY, pending && "opacity-60", className)}
      {...props}
    >
      {pending ? (
        <>
          <Loader2 className="size-5 animate-spin" aria-hidden />
          {pendingLabel}
        </>
      ) : (
        children
      )}
    </Button>
  );
}

/** Big red button: the one main thing to do on a screen. */
export function PrimaryButton(props: BigButtonProps) {
  return <BigButton look="primary" {...props} />;
}

/** Big outlined button: any other choice. */
export function SecondaryButton(props: BigButtonProps) {
  return <BigButton look="secondary" {...props} />;
}

type BigLinkProps = Omit<React.ComponentProps<typeof Link>, "className"> & { className?: string };

/** PrimaryButton that opens a page. */
export function PrimaryLink({ className, ...props }: BigLinkProps) {
  return (
    <Link data-slot="button" className={cn(buttonVariants(), PRIMARY, className)} {...props} />
  );
}

/** SecondaryButton that opens a page. */
export function SecondaryLink({ className, ...props }: BigLinkProps) {
  return (
    <Link
      data-slot="button"
      className={cn(buttonVariants({ variant: "outline" }), SECONDARY, className)}
      {...props}
    />
  );
}

// ─── Messages and fields ───────────────────────────────────────────────────

/** Red sentence beside the field it is about. Renders nothing without text. */
export function FieldError({
  id,
  className,
  children,
}: {
  id?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  if (!children) return null;
  return (
    <p
      id={id}
      role="alert"
      className={cn("flex items-start gap-2 text-base font-medium text-red-300", className)}
    >
      <AlertTriangle className="mt-1 size-5 shrink-0" aria-hidden />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

/** What `Field` hands to the input so its label, help and error are linked. */
export type FieldInputProps = {
  id: string;
  "aria-describedby": string | undefined;
  "aria-invalid": true | undefined;
};

/** Label, help line, input and error, tied together: `{(props) => <Input {...props} />}`. */
export function Field({
  label,
  help,
  error,
  className,
  children,
}: {
  label: React.ReactNode;
  help?: React.ReactNode;
  error?: React.ReactNode;
  className?: string;
  children: (props: FieldInputProps) => React.ReactNode;
}) {
  const id = useId();
  const helpId = `${id}-help`;
  const errorId = `${id}-error`;
  const describedBy = [help && helpId, error && errorId].filter(Boolean).join(" ");
  return (
    <div className={cn("space-y-2", className)}>
      <label htmlFor={id} className="block text-base font-semibold text-white">
        {label}
      </label>
      {help && (
        <p id={helpId} className="text-base text-zinc-300">
          {help}
        </p>
      )}
      {children({
        id,
        "aria-describedby": describedBy || undefined,
        "aria-invalid": error ? true : undefined,
      })}
      <FieldError id={errorId}>{error}</FieldError>
    </div>
  );
}

const NOTICE = {
  info: { box: "border-zinc-600 bg-zinc-900", icon: Info, color: "text-zinc-300" },
  success: { box: "border-green-700 bg-green-950/60", icon: CheckCircle2, color: "text-green-400" },
  warning: { box: "border-yellow-600/70 bg-yellow-950/40", icon: AlertTriangle, color: "text-yellow-300" },
  error: { box: "border-red-600 bg-red-950/50", icon: AlertTriangle, color: "text-red-300" },
} as const;

/** Boxed message that stays on the page. The "error" tone is read out at once. */
export function Notice({
  tone = "info",
  title,
  className,
  children,
}: {
  tone?: keyof typeof NOTICE;
  title?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  const { box, icon: Icon, color } = NOTICE[tone];
  return (
    <div
      role={tone === "error" ? "alert" : undefined}
      className={cn("flex items-start gap-3 rounded-xl border p-4 text-base text-zinc-100", box, className)}
    >
      <Icon className={cn("mt-0.5 size-6 shrink-0", color)} aria-hidden />
      <div className="min-w-0 flex-1 space-y-1 break-words">
        {title && <p className="font-semibold text-white">{title}</p>}
        {children}
      </div>
    </div>
  );
}

// ─── One question per screen ───────────────────────────────────────────────

/** Moves the reader to the top and to the heading whenever `key` changes. */
function useHeadingFocus(key: string) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    ref.current?.focus({ preventScroll: true });
  }, [key]);
  return ref;
}

/**
 * One question: "Step 2 of 5", the question, one help line, the answer, then
 * Next and Back. It is a <form>, so Enter means Next; do not put another form
 * inside, and give plain <button>s type="button".
 * Next is never greyed out: check the answer in `onNext` and pass `error`.
 */
export function StepScreen({
  number,
  total,
  question,
  help,
  error,
  onNext,
  nextLabel = "Next",
  onBack,
  backHref,
  backLabel = "Back",
  pending = false,
  pendingLabel,
  className,
  children,
}: {
  /** Leave out `number` and `total` for an intro screen. */
  number?: number;
  total?: number;
  question: string;
  help?: React.ReactNode;
  /** One sentence saying what is missing. Shown under the question. */
  error?: React.ReactNode;
  /** Leave out to hide Next. */
  onNext?: () => void;
  nextLabel?: string;
  onBack?: () => void;
  /** Where Back goes when there is no `onBack`, such as on the first question. */
  backHref?: string;
  backLabel?: string;
  pending?: boolean;
  pendingLabel?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const id = useId();
  const headingRef = useHeadingFocus(`${number ?? ""} ${question}`);
  const errorRef = useRef<HTMLDivElement>(null);
  // Counts taps on Next, so the same error is shown and read out again.
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: "center" });
  }, [error, tries]);

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        // React also sends submits from forms in dialogs opened by this screen.
        if (event.target !== event.currentTarget || pending || !onNext) return;
        setTries((n) => n + 1);
        onNext();
      }}
      className={cn("mx-auto w-full max-w-lg space-y-6", className)}
    >
      <div className="space-y-2">
        {number !== undefined && total !== undefined && (
          <p className="text-base font-medium text-zinc-300">
            Step {number} of {total}
          </p>
        )}
        <h1
          id={`${id}-question`}
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl leading-tight font-bold break-words text-white outline-none sm:text-3xl"
        >
          {question}
        </h1>
        {help && (
          <div id={`${id}-help`} className="text-base text-zinc-300">
            {help}
          </div>
        )}
        <div ref={errorRef}>
          <FieldError key={tries} id={`${id}-error`}>
            {error}
          </FieldError>
        </div>
      </div>

      {children && (
        <div
          role="group"
          aria-labelledby={`${id}-question`}
          aria-describedby={
            [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") || undefined
          }
          className="space-y-3"
        >
          {children}
        </div>
      )}

      <div className="space-y-3">
        {onNext && (
          <PrimaryButton type="submit" pending={pending} pendingLabel={pendingLabel}>
            {nextLabel}
          </PrimaryButton>
        )}
        {onBack ? (
          <SecondaryButton onClick={onBack} disabled={pending}>
            {backLabel}
          </SecondaryButton>
        ) : (
          backHref && <SecondaryLink href={backHref}>{backLabel}</SecondaryLink>
        )}
      </div>
    </form>
  );
}

/** One answer to tap: full width, with a check mark and "Chosen" when picked. */
export function BigChoice({
  selected,
  onSelect,
  help,
  disabled,
  className,
  children,
}: {
  selected: boolean;
  onSelect: () => void;
  /** Small second line, such as "Most shops choose this". */
  help?: React.ReactNode;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        "flex min-h-14 w-full items-center gap-3 rounded-xl border-2 px-4 py-3 text-left text-white transition-colors disabled:opacity-50",
        selected ? "border-red-500 bg-red-600/20" : "border-zinc-600 bg-zinc-900 hover:bg-zinc-800",
        className
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-semibold break-words">{children}</span>
        {help && <span className="block text-base break-words text-zinc-300">{help}</span>}
      </span>
      {selected && (
        <span className="flex shrink-0 items-center gap-1 text-base font-semibold">
          <Check className="size-6 text-green-400" aria-hidden />
          Chosen
        </span>
      )}
    </button>
  );
}

/**
 * Closed section for everything most owners never need. Its fields stay on the
 * page while closed, so their values are kept. Set `reveal` to open it when a
 * field inside has an error.
 */
export function MoreOptions({
  title = "More options",
  reveal = false,
  className,
  children,
}: {
  title?: string;
  reveal?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (reveal && ref.current) ref.current.open = true;
  }, [reveal]);
  return (
    <details ref={ref} className={cn("group/more rounded-xl border border-zinc-600", className)}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 text-base font-semibold text-white [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 break-words">{title}</span>
        <ChevronDown className="size-6 shrink-0 transition-transform group-open/more:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-4 px-4 pt-1 pb-4">{children}</div>
    </details>
  );
}

/** Finished screen: a green panel that stays, what happens next, then buttons. */
export function DoneScreen({
  title,
  message,
  nextTitle = "What happens next",
  next,
  className,
  children,
}: {
  title: string;
  message?: React.ReactNode;
  nextTitle?: string;
  /** Numbered lines. A line may hold its own button. */
  next?: React.ReactNode[];
  className?: string;
  /** The buttons at the bottom. */
  children?: React.ReactNode;
}) {
  const headingRef = useHeadingFocus(title);
  return (
    <div className={cn("mx-auto w-full max-w-lg space-y-6", className)}>
      <div className="space-y-2 rounded-2xl border-2 border-green-600 bg-green-950/60 p-5">
        <CheckCircle2 className="size-10 text-green-400" aria-hidden />
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl leading-tight font-bold break-words text-white outline-none sm:text-3xl"
        >
          {title}
        </h1>
        {message && <div className="text-base text-zinc-100">{message}</div>}
      </div>
      {next && next.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-lg font-semibold text-white">{nextTitle}</h2>
          <ol className="space-y-4">
            {next.map((line, i) => (
              <li key={i} className="flex gap-3 text-base text-zinc-100">
                <span className="shrink-0 font-bold">{i + 1}.</span>
                <div className="min-w-0 flex-1 space-y-3 break-words">{line}</div>
              </li>
            ))}
          </ol>
        </div>
      )}
      {children && <div className="space-y-3">{children}</div>}
    </div>
  );
}

/** "Please wait" line for the moment before saved answers are read. */
export function PleaseWait({ children = "Loading. Please wait…" }: { children?: React.ReactNode }) {
  return (
    <p role="status" className="flex items-center justify-center gap-3 py-10 text-lg text-zinc-300">
      <Loader2 className="size-6 animate-spin" aria-hidden />
      {children}
    </p>
  );
}

/**
 * Asks before something important. Replaces confirm() and prompt(); put the
 * reason choices or text box in `children`.
 * `onConfirm` may return a sentence to show as an error and stay open. Anything
 * else closes the dialog, and a lost connection keeps it open with a message.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = "No, go back",
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  /** Say what will happen, such as "Yes, delete this shop". */
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => Promise<string | void> | string | void;
  children?: React.ReactNode;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function change(nextOpen: boolean) {
    if (pending) return;
    setError(null);
    onOpenChange(nextOpen);
  }

  async function confirm() {
    setPending(true);
    setError(null);
    try {
      const problem = await onConfirm();
      if (problem) setError(problem);
      else onOpenChange(false);
    } catch (e) {
      setError(explainFailure(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      {/* Starts on "No", so a stray Enter does nothing. */}
      <DialogContent
        showCloseButton={false}
        initialFocus={cancelRef}
        className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto border border-zinc-600 bg-zinc-900 p-5 sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="text-xl leading-tight font-bold text-white">{title}</DialogTitle>
          {description && (
            <DialogDescription render={<div />} className="text-base text-zinc-200">
              {description}
            </DialogDescription>
          )}
        </DialogHeader>
        {children && <div className="space-y-3">{children}</div>}
        <FieldError>{error}</FieldError>
        <div className="space-y-3">
          <PrimaryButton onClick={confirm} pending={pending}>
            {confirmLabel}
          </PrimaryButton>
          <SecondaryButton ref={cancelRef} onClick={() => change(false)} disabled={pending}>
            {cancelLabel}
          </SecondaryButton>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Moving between questions ──────────────────────────────────────────────

/** How many questions this wizard has added to the browser history so far. */
function stepDepth(): number {
  const depth = (window.history.state as { ttStep?: unknown } | null)?.ttStep;
  return typeof depth === "number" ? depth : 0;
}

function stepUrl(step: string, from?: string): string {
  const query = new URLSearchParams(window.location.search);
  query.set("step", step);
  if (from) query.set("from", from);
  else query.delete("from");
  return `${window.location.pathname}?${query}`;
}

const noChanges = () => () => {};

/** False while the page first loads, when kept answers cannot be read yet. */
function useLoaded(): boolean {
  return useSyncExternalStore(
    noChanges,
    () => true,
    () => false
  );
}

/** `?step=` value once everything is saved. Not a question name. */
const DONE = "done";

/**
 * Keeps the current question in `?step=`, so the phone's Back button goes back
 * one question. Keep the answers in `useDraft`; this only keeps the place.
 * The component must sit inside <Suspense>.
 *
 *   const steps = useSteps(["stamps", "gift", "check"], { isAnswered });
 *   <StepScreen {...steps.screen} question="…" onNext={() => { …; steps.next(); }} />
 *
 * `steps` may change between renders, such as when an extra question is needed.
 */
export function useSteps<S extends string>(
  steps: readonly S[],
  {
    isAnswered,
    exitHref = "/admin",
  }: {
    /** Stops an old link or Back from opening a question before its turn. */
    isAnswered?: (step: S) => boolean;
    /** Where the browser's Back goes after `finish()`. */
    exitHref?: string;
  } = {}
) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const [justFinished, setJustFinished] = useState(false);
  const loaded = useLoaded();

  const asked = params.get("step");
  const finished = justFinished || asked === DONE;
  const firstOpen = isAnswered ? steps.findIndex((s) => !isAnswered(s)) : -1;
  const furthest = firstOpen === -1 ? steps.length - 1 : firstOpen;
  const index = Math.min(Math.max(steps.indexOf(asked as S), 0), furthest);
  const step = steps[index];
  // Set by change(): the question to return to after this one.
  const from = steps.find((s, i) => i > index && s === params.get("from"));

  // The link asks for a later question, but this one has no answer yet. Put
  // this one in the link. Otherwise the screen would move on by itself as soon
  // as the answer is long enough, while the owner is still typing.
  const tooEarly = loaded && !finished && steps.indexOf(asked as S) > index;
  useEffect(() => {
    if (!tooEarly) return;
    // The link has already changed again, such as after finish().
    if (new URLSearchParams(window.location.search).get("step") !== asked) return;
    window.history.replaceState({ ttStep: stepDepth() }, "", stepUrl(step, from));
  }, [tooEarly, asked, step, from]);

  // After finishing, Back must not reopen the last question and send it twice.
  useEffect(() => {
    if (!finished) return;
    const leave = () => {
      if (window.location.pathname === pathname) router.replace(exitHref);
    };
    window.addEventListener("popstate", leave);
    return () => window.removeEventListener("popstate", leave);
  }, [finished, pathname, exitHref, router]);

  function open(target: S, comeBackTo?: S) {
    // A quick double tap must not add the same question twice.
    const now = new URLSearchParams(window.location.search);
    if (now.get("step") === target && now.get("from") === (comeBackTo ?? null)) return;
    window.history.pushState({ ttStep: stepDepth() + 1 }, "", stepUrl(target, comeBackTo));
  }

  function back() {
    if (stepDepth() > 0 && asked === step) window.history.back();
    else if (from && steps.indexOf(from) <= furthest) window.history.replaceState(null, "", stepUrl(from));
    else if (index > 0) window.history.replaceState(null, "", stepUrl(steps[index - 1]));
  }

  const onBack = index > 0 || from ? back : undefined;

  return {
    /** The question to show now. */
    step,
    /**
     * True after `finish()`: show the DoneScreen. It stays true when the owner
     * opens another page from there and comes back, so keep what the DoneScreen
     * needs (an id, a date) in a second useDraft. If that is missing, show the
     * questions instead.
     */
    finished,
    /** Spread on StepScreen. `onBack` is missing on the first question. */
    screen: { number: index + 1, total: steps.length, onBack },
    /** Next question, or back to where `change()` was called. */
    next() {
      const target = from ?? steps[index + 1];
      // `from` stays in the link, in case a question before it needs an answer first.
      if (target) open(target, from);
    },
    back,
    /** Opens one question. */
    goTo: (target: S) => open(target),
    /** For "Change" buttons and server errors: Next then returns to this question. */
    change: (target: S) => open(target, step),
    /** Call when saved, then clear the draft. */
    finish() {
      setJustFinished(true);
      window.history.replaceState({ ttStep: stepDepth() }, "", stepUrl(DONE));
    },
    /** Starts again from the first question. */
    restart() {
      setJustFinished(false);
      window.history.replaceState(null, "", stepUrl(steps[0]));
    },
  };
}

// ─── Keeping answers ───────────────────────────────────────────────────────

const DRAFT_PREFIX = "tt-draft:";
/** Changed in localStorage to tell other tabs to forget their answers too. */
const FORGET_KEY = "tt-drafts-forgotten";
// Used only when the browser refuses sessionStorage (full, or blocked).
const memoryDrafts = new Map<string, string>();
const draftListeners = new Set<() => void>();

function subscribeToDrafts(listener: () => void) {
  draftListeners.add(listener);
  return () => {
    draftListeners.delete(listener);
  };
}

function readDraft(key: string): string {
  const kept = memoryDrafts.get(key);
  if (kept !== undefined) return kept;
  try {
    return window.sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function writeDraft(key: string, value: string | null) {
  memoryDrafts.delete(key);
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
    if (value !== null) memoryDrafts.set(key, value);
  }
  draftListeners.forEach((listener) => listener());
}

function parseDraft<T extends object>(initial: T, raw: string | null): T {
  if (!raw) return initial;
  try {
    return { ...initial, ...(JSON.parse(raw) as Partial<T>) };
  } catch {
    return initial;
  }
}

const DraftOwner = createContext({ accountId: "", merchantId: "" });

/**
 * Says whose answers `useDraft` keeps, so one person or shop owner never sees
 * the answers of another. Set by the dashboard layout.
 */
export function DraftScope({
  accountId,
  merchantId,
  children,
}: {
  /** The person who is signed in. */
  accountId: string;
  /** Whose shop is being changed. Not the same while staff act as a merchant. */
  merchantId: string;
  children: React.ReactNode;
}) {
  const owner = useMemo(() => ({ accountId, merchantId }), [accountId, merchantId]);

  // Someone signed in or out, or acting as a merchant changed, in another tab.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === FORGET_KEY) forgetDrafts();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  return <DraftOwner.Provider value={owner}>{children}</DraftOwner.Provider>;
}

/**
 * Keeps answers while the owner moves between questions, reloads, or loses the
 * connection. Cleared by `clear()`, `clearAllDrafts()`, or when the tab closes.
 * Plain JSON only: a chosen photo cannot be kept here.
 *
 * Kept for one merchant (see DraftScope). Use `per: "account"` when the answers
 * are saved to the signed-in account, also while acting as a merchant.
 *
 * `ready` is false while the page first loads, because the server cannot see
 * saved answers. Show <PleaseWait /> until then.
 */
export function useDraft<T extends object>(
  name: string,
  initial: T,
  { per = "merchant" }: { per?: "merchant" | "account" } = {}
) {
  const { accountId, merchantId } = useContext(DraftOwner);
  const key = `${DRAFT_PREFIX}${per === "account" ? accountId : merchantId}:${name}`;
  const [start] = useState(initial);
  const raw = useSyncExternalStore(
    subscribeToDrafts,
    () => readDraft(key),
    () => null
  );
  const draft = useMemo(() => parseDraft(start, raw), [start, raw]);

  /** Changes only the answers given. */
  const update = useCallback(
    (patch: Partial<T> | ((current: T) => Partial<T>)) => {
      const current = parseDraft(start, readDraft(key));
      const change = typeof patch === "function" ? patch(current) : patch;
      writeDraft(key, JSON.stringify({ ...current, ...change }));
    },
    [key, start]
  );

  const clear = useCallback(() => writeDraft(key, null), [key]);

  return { draft, update, clear, ready: raw !== null };
}

/** Forgets every answer kept in this tab. */
function forgetDrafts() {
  memoryDrafts.clear();
  try {
    Object.keys(window.sessionStorage)
      .filter((key) => key.startsWith(DRAFT_PREFIX))
      .forEach((key) => window.sessionStorage.removeItem(key));
  } catch {
    // Storage is blocked, so nothing was saved there.
  }
  draftListeners.forEach((listener) => listener());
}

/**
 * Forgets every kept answer, in all tabs. Called on sign-in, on sign-out, and
 * when acting as a merchant starts or stops, so the next person starts clean.
 */
export function clearAllDrafts() {
  forgetDrafts();
  try {
    window.localStorage.setItem(FORGET_KEY, String(Date.now()));
  } catch {
    // Storage is blocked, so other tabs kept nothing either.
  }
}
