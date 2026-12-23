"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  getBusinesses,
  deleteBusiness,
  getBusinessAccessState,
  getMerchantPlan,
  submitBusinessForVerification,
} from "@/lib/actions/business";
import {
  ConfirmDialog,
  FieldError,
  MoreOptions,
  NO_CONNECTION,
  Notice,
  PAGE_IS_OLD,
  PleaseWait,
  PrimaryButton,
  PrimaryLink,
  SecondaryButton,
  SecondaryLink,
  tryAction,
} from "@/components/dashboard/merchant-ui";
import { DEFAULT_SERVICE_RADIUS_M } from "@/lib/constants/service-radius";
import {
  ESTABLISHMENT_TYPES,
  DEFAULT_HOURS,
  type EstablishmentType,
  type BusinessHoursInput,
  type ExtendedBusinessInput,
} from "@/lib/validations/marketplace";
import { BusinessForm, DAYS, fullAddress } from "./business-form";
import { BusinessSetup } from "./business-setup";

const PAGE = "/admin/business";

const STATUS: Record<string, { label: string; className: string }> = {
  unsubmitted: { label: "Not sent yet", className: "border-yellow-600 text-yellow-300" },
  pending: { label: "We are checking it", className: "border-yellow-600 text-yellow-300" },
  approved: { label: "Approved", className: "border-green-600 text-green-300" },
  rejected: { label: "Please fix", className: "border-red-500 text-red-300" },
  suspended: { label: "Paused by TravelTomo", className: "border-red-500 text-red-300" },
};

type Business = Awaited<ReturnType<typeof getBusinesses>>[number];
type AccessState = Awaited<ReturnType<typeof getBusinessAccessState>>;
type Plan = Awaited<ReturnType<typeof getMerchantPlan>>;

/** The saved shop as form values. Every column must be sent back on save. */
function businessToForm(biz: Record<string, unknown>): ExtendedBusinessInput {
  const et = (biz.establishment_type ?? biz.category ?? "restaurant") as EstablishmentType;
  const hours = (biz.hours ?? {}) as Partial<BusinessHoursInput>;
  return {
    name: (biz.name as string) ?? "",
    description: (biz.description as string) ?? "",
    address: (biz.address as string) ?? "",
    city: (biz.city as string) ?? "Angeles City",
    establishment_type: ESTABLISHMENT_TYPES.includes(et) ? et : "restaurant",
    latitude: (biz.latitude as number) ?? 15.143,
    longitude: (biz.longitude as number) ?? 120.586,
    service_radius_meters: (biz.service_radius_meters as number) ?? DEFAULT_SERVICE_RADIUS_M,
    timezone: (biz.timezone as string) ?? "Asia/Manila",
    contact_email: (biz.contact_email as string) ?? "",
    contact_phone: (biz.contact_phone as string) ?? "",
    website: (biz.website as string) ?? "",
    hours: Object.fromEntries(
      DAYS.map((d) => {
        const { open, close, closed } = hours[d] ?? DEFAULT_HOURS[d];
        return [d, { open: open ?? "", close: close ?? "", closed: !!closed }];
      })
    ) as BusinessHoursInput,
    google_place_id: (biz.google_place_id as string) ?? "",
  };
}

export default function BusinessPage() {
  return (
    <Suspense fallback={<PleaseWait />}>
      <MyShop />
    </Suspense>
  );
}

function MyShop() {
  const router = useRouter();
  const params = useSearchParams();
  const [data, setData] = useState<{ shops: Business[]; access: AccessState; plan: Plan } | null>(null);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    const result = await tryAction(() =>
      Promise.all([getBusinesses(), getBusinessAccessState(), getMerchantPlan()])
    );
    // getBusinesses() gives an empty list on an error too. The plan count tells
    // the two apart, so an owner with a shop is never asked to add it again.
    if (!Array.isArray(result) || (result[0].length === 0 && result[2].used > 0)) {
      setFailed(true);
      return;
    }
    const [shops, access, plan] = result;
    setFailed(false);
    setData({ shops, access, plan });
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() only sets state after its request
    load();
  }, [load]);

  // "My shop" in the menu, tapped on the finished screen, keeps this page open
  // with the old list. Load the new shop then.
  const finished = params.get("step") === "done";
  const wasFinished = useRef(false);
  useEffect(() => {
    if (wasFinished.current && !finished) load();
    wasFinished.current = finished;
  }, [finished, load]);

  const editId = params.get("edit");
  const editing = data?.shops.find((shop) => shop.id === editId);

  // Back on the list after saving: read out what happened.
  useEffect(() => {
    if (!message || editing) return;
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [message, editing]);

  if (!data) {
    if (!failed) return <PleaseWait />;
    return (
      <div className="mx-auto w-full max-w-2xl space-y-6">
        <h1 className="text-3xl font-bold text-white">My shop</h1>
        <Notice tone="error" title="We could not open your shop.">
          <p>Please check your internet and try again.</p>
        </Notice>
        <PrimaryButton
          onClick={() => {
            setFailed(false);
            load();
          }}
        >
          Try again
        </PrimaryButton>
      </div>
    );
  }

  const { shops, access, plan } = data;

  // The server refuses these accounts too. This only says why.
  if (!access.canWrite) return <NoAccess access={access} />;

  const needsReview = access.role !== "superadmin";
  const adding = params.get("add") === "1";

  if (shops.length === 0) return <BusinessSetup needsReview={needsReview} />;
  if (adding && plan.canAddMore) return <BusinessSetup needsReview={needsReview} backHref={PAGE} />;

  if (editing) {
    return (
      <BusinessForm
        key={editing.id}
        businessId={editing.id}
        initialForm={businessToForm(editing)}
        initialStatus={editing.verification_status ?? "unsubmitted"}
        notes={editing.verification_notes}
        needsReview={needsReview}
        onSaved={async (text) => {
          await load();
          setMessage(text);
          router.replace(PAGE);
        }}
        onCancel={() => router.replace(PAGE)}
      />
    );
  }

  const addAnother = plan.canAddMore ? (
    <SecondaryLink href={`${PAGE}?add=1`}>Add another shop</SecondaryLink>
  ) : (
    <div className="space-y-3">
      <p className="text-base text-zinc-200">
        Your plan allows {plan.businessLimit} {plan.businessLimit === 1 ? "shop" : "shops"}.
      </p>
      <SecondaryLink href="/admin/billing">See plans</SecondaryLink>
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-bold text-white outline-none">
        {shops.length === 1 ? "My shop" : "My shops"}
      </h1>

      <div role="status">{message && <Notice tone="success">{message}</Notice>}</div>
      {failed && (
        <Notice tone="warning">This page may show old details. Please open it again.</Notice>
      )}

      {shops.map((shop) => (
        <ShopCard
          key={shop.id}
          shop={shop}
          onEdit={() => setMessage(null)}
          onChanged={async (text) => {
            await load();
            setMessage(text);
          }}
          onDeleted={async () => {
            toast.success("Your shop is deleted.");
            setMessage(null);
            await load();
            router.replace(PAGE);
          }}
        >
          {shops.length === 1 && addAnother}
        </ShopCard>
      ))}

      {shops.length > 1 && addAnother}
    </div>
  );
}

function ShopCard({
  shop,
  onEdit,
  onChanged,
  onDeleted,
  children,
}: {
  shop: Business;
  onEdit: () => void;
  onChanged: (message: string) => Promise<void>;
  onDeleted: () => Promise<void>;
  /** More to show under More options. */
  children?: React.ReactNode;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const status = (shop.verification_status as string | null) ?? "unsubmitted";
  const { label, className } = STATUS[status] ?? STATUS.unsubmitted;
  const editHref = `${PAGE}?edit=${shop.id}`;

  async function send() {
    setError(null);
    setSending(true);
    const result = await tryAction(() => submitBusinessForVerification(shop.id));
    setSending(false);
    if ("error" in result) {
      setError(
        result.error === NO_CONNECTION || result.error === PAGE_IS_OLD
          ? result.error
          : "We could not send your shop. Please try again. If it happens again, ask us for help."
      );
      return;
    }
    await onChanged("We got your shop. We will check it. You do not need to do anything now.");
  }

  return (
    <section className="space-y-5 rounded-2xl border border-zinc-600 bg-zinc-900 p-5">
      <div className="space-y-2">
        <h2 className="text-2xl leading-tight font-bold break-words text-white">{shop.name}</h2>
        <p className="text-base break-words text-zinc-200">{fullAddress(shop.address ?? "", shop.city ?? "")}</p>
        <p className={`inline-block rounded-full border px-4 py-1 text-base font-semibold ${className}`}>{label}</p>
      </div>

      {status === "pending" && (
        <p className="text-base text-zinc-200">You do not need to do anything now. Come back here to see the answer.</p>
      )}
      {status === "rejected" && (
        <Notice tone="warning" title="Please fix your shop details, then send them again.">
          {shop.verification_notes && <p className="whitespace-pre-line">{shop.verification_notes}</p>}
        </Notice>
      )}

      <div className="space-y-3">
        <FieldError>{error}</FieldError>
        {status === "unsubmitted" && (
          <PrimaryButton onClick={send} pending={sending} pendingLabel="Sending. Please wait…">
            Send my shop
          </PrimaryButton>
        )}
        {status === "suspended" && <PrimaryLink href="/help">Get help</PrimaryLink>}
        {status === "rejected" ? (
          <PrimaryLink href={editHref} onClick={onEdit}>
            Change shop details
          </PrimaryLink>
        ) : (
          <SecondaryLink href={editHref} onClick={onEdit}>
            Change shop details
          </SecondaryLink>
        )}
      </div>

      <MoreOptions>
        {children}
        <SecondaryButton onClick={() => setConfirmDelete(true)} className="text-red-300 hover:text-red-200">
          Delete this shop
        </SecondaryButton>
      </MoreOptions>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${shop.name}?`}
        description="Its stamp cards, its quests and your customers' stamps will be deleted too. You cannot undo this."
        confirmLabel="Yes, delete this shop"
        onConfirm={async () => {
          const result = await deleteBusiness(shop.id);
          if (result.error) return "We could not delete this shop. Please try again, or ask us for help.";
          await onDeleted();
        }}
      />
    </section>
  );
}

/**
 * Shown while the account itself is not approved. A new owner must not be able
 * to send a shop before an admin has reviewed the account.
 */
function NoAccess({ access }: { access: AccessState }) {
  const signedOut = access.reason === "unauthenticated";
  const checking = access.merchantStatus === "pending";
  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <h1 className="text-3xl font-bold text-white">My shop</h1>
      {signedOut ? (
        <>
          <Notice tone="warning" title="You are signed out." />
          <PrimaryLink href="/admin/login">Sign in</PrimaryLink>
        </>
      ) : checking ? (
        <>
          <Notice title="We are checking your account.">
            <p>
              You do not need to do anything now. Come back to Home to see the answer. Next, you will add your shop.
            </p>
          </Notice>
          <SecondaryLink href="/admin">Go to Home</SecondaryLink>
        </>
      ) : (
        <>
          <Notice tone="warning" title="Your account is not active.">
            <p>Please ask us for help.</p>
          </Notice>
          <PrimaryLink href="/help">Get help</PrimaryLink>
        </>
      )}
    </div>
  );
}
