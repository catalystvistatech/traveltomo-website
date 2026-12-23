import { redirect } from "next/navigation";
import Link from "next/link";
import {
  getCurrentUser,
  signOut,
  requestMerchantAccess,
  type UserProfile,
} from "@/lib/actions/auth";
import { SidebarProvider, SidebarInset, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar, MerchantHeader } from "@/components/dashboard/app-sidebar";
import { DraftScope, PrimaryButton, PrimaryLink, SecondaryButton } from "@/components/dashboard/merchant-ui";
import { ActAsBanner } from "@/components/dashboard/act-as-banner";
import { resolveMerchantScope } from "@/lib/actions/scope";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { LogOut, Store, ArrowLeft, Clock, XCircle, PauseCircle } from "lucide-react";
import "./merchant-ui.css";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();

  if (!user) redirect("/admin/login");

  if (user.role === "user") {
    return <AccessDeniedScreen user={user} />;
  }

  // Shop owners get larger text and a simple header. Staff never do, also while
  // acting as a merchant: their own role stays "superadmin".
  if (user.role === "merchant") {
    return (
      <SidebarProvider
        data-ui="merchant"
        style={{ "--sidebar-width": "19rem" } as React.CSSProperties}
      >
        <AppSidebar user={user} />
        <SidebarInset className="min-w-0">
          <MerchantHeader />
          <div className="min-w-0 flex-1 bg-zinc-950 p-4 md:p-6">
            <DraftScope accountId={user.id} merchantId={user.id}>
              {children}
            </DraftScope>
          </div>
        </SidebarInset>
      </SidebarProvider>
    );
  }

  // Resolved server-side on every render, so the banner cannot disagree with
  // the scope the actions actually use.
  const scope = await resolveMerchantScope();
  const actingAs = scope?.actingAs ?? null;

  return (
    <SidebarProvider>
      <AppSidebar user={user} />
      <SidebarInset>
        {actingAs && (
          <ActAsBanner
            merchantName={actingAs.displayName}
            expiresAt={actingAs.expiresAt}
          />
        )}
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-zinc-800 bg-zinc-950 px-4">
          <SidebarTrigger className="text-zinc-400 hover:text-white" />
          <Separator orientation="vertical" className="h-4 bg-zinc-700" />
          <div className="flex-1" />
          <Badge
            variant="outline"
            className={
              actingAs
                ? "border-amber-600 text-amber-300 text-xs"
                : "border-zinc-700 text-zinc-400 text-xs"
            }
          >
            {actingAs ? `acting as merchant` : user.role}
          </Badge>
        </header>
        <main className="flex-1 bg-zinc-950 p-6">
          <DraftScope accountId={user.id} merchantId={scope?.merchantId ?? user.id}>
            {children}
          </DraftScope>
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}

function AccessDeniedScreen({ user }: { user: UserProfile }) {
  const status = user.merchant_request_status ?? "none";

  async function handleSignOut() {
    "use server";
    await signOut();
    redirect("/admin/login");
  }

  async function handleRequestMerchant() {
    "use server";
    await requestMerchantAccess();
  }

  return (
    <div
      data-ui="merchant"
      className="flex min-h-screen items-center justify-center bg-zinc-950 px-4 py-6 text-white"
    >
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-xl sm:p-8">
        <header className="space-y-2 text-center">
          <h1 className="text-2xl font-bold">This page is for shop owners</h1>
          <p className="text-sm text-zinc-300">
            You are signed in with a traveler account.
          </p>
        </header>

        <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-700 text-sm font-bold">
              {(user.display_name ?? user.email)[0]?.toUpperCase() ?? "?"}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {user.display_name ?? "Signed in"}
              </p>
              <p className="truncate text-xs text-zinc-400">{user.email}</p>
            </div>
          </div>
        </div>

        <MerchantRequestPanel
          status={status}
          requestAction={handleRequestMerchant}
        />

        <form action={handleSignOut} className="flex flex-col gap-2">
          <SecondaryButton type="submit">
            <LogOut className="size-5" aria-hidden />
            Sign out
          </SecondaryButton>
        </form>

        <div className="text-center">
          <Link
            href="/"
            className="inline-flex min-h-12 items-center gap-2 text-sm text-zinc-300 underline underline-offset-4 hover:text-white"
          >
            <ArrowLeft className="size-5" aria-hidden />
            Go to the TravelTomo website
          </Link>
        </div>
      </div>
    </div>
  );
}

function MerchantRequestPanel({
  status,
  requestAction,
}: {
  status: string;
  requestAction: () => Promise<void>;
}) {
  if (status === "pending") {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-yellow-900/60 bg-yellow-900/10 p-4 text-sm text-yellow-300">
        <Clock className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <p className="font-medium">We are checking your account.</p>
          <p className="text-xs text-yellow-200">
            You do not need to do anything now. Come back to this page to see
            the answer.
          </p>
        </div>
      </div>
    );
  }

  if (status === "rejected") {
    return (
      <div className="space-y-3">
        <div className="flex items-start gap-3 rounded-lg border border-red-900/60 bg-red-900/10 p-4 text-sm text-red-300">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">We could not approve your shop account.</p>
            <p className="text-xs text-red-200">Please ask us for help.</p>
          </div>
        </div>
        <PrimaryLink href="/help">Get help</PrimaryLink>
      </div>
    );
  }

  if (status === "suspended") {
    return (
      <div className="space-y-3">
        <div className="flex items-start gap-3 rounded-lg border border-zinc-800 bg-zinc-950/60 p-4 text-sm text-zinc-300">
          <PauseCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">Your shop account is paused by TravelTomo.</p>
            <p className="text-xs text-zinc-300">Please ask us for help.</p>
          </div>
        </div>
        <PrimaryLink href="/help">Get help</PrimaryLink>
      </div>
    );
  }

  return (
    <form action={requestAction} className="space-y-2">
      <PrimaryButton type="submit">
        <Store className="size-5" aria-hidden />
        Ask for a shop account
      </PrimaryButton>
      <p className="text-center text-xs text-zinc-300">
        We check every request before you can add a shop.
      </p>
    </form>
  );
}
