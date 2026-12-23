"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Store,
  Trophy,
  Gift,
  BarChart3,
  Shield,
  ShieldCheck,
  MapPin,
  Users,
  LogOut,
  ListChecks,
  CheckCircle2,
  Megaphone,
  FileStack,
  Inbox,
  History,
  CreditCard,
  Search,
  HelpCircle,
  UserCog,
  Stamp,
  ScanLine,
  Globe,
  House,
  Menu,
} from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { MoreOptions, clearAllDrafts, tryAction } from "@/components/dashboard/merchant-ui";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarFooter,
  useSidebar,
} from "@/components/ui/sidebar";
import { signOut } from "@/lib/actions/auth";
import type { UserProfile } from "@/lib/actions/auth";
import { cn } from "@/lib/utils";

type NavItem = {
  title: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
};
type NavGroup = { label: string; items: NavItem[] };

/** Shop owners get a short menu in plain words. Staff keep the full one. */
export function AppSidebar({ user }: { user: UserProfile }) {
  return user.role === "merchant" ? <MerchantSidebar user={user} /> : <StaffSidebar user={user} />;
}

function isActive(pathname: string, href: string) {
  return href === "/admin"
    ? pathname === "/admin"
    : pathname === href || pathname.startsWith(href + "/");
}

function useSignOut() {
  const router = useRouter();
  return async function handleSignOut() {
    const failed = await tryAction(() => signOut());
    if (failed) {
      toast.error(failed.error);
      return;
    }
    clearAllDrafts();
    router.push("/admin/login");
    router.refresh();
  };
}

const MERCHANT_MENU: NavItem[] = [
  { title: "Home", href: "/admin", icon: House },
  { title: "Give stamps and prizes", href: "/admin/counter", icon: ScanLine },
  { title: "Stamp cards", href: "/admin/stamp-cards", icon: Stamp },
  { title: "Quests", href: "/admin/travel-challenges", icon: Trophy },
  { title: "Check visits", href: "/admin/completions", icon: CheckCircle2 },
  { title: "My shop", href: "/admin/business", icon: Store },
];

const MERCHANT_MORE: NavItem[] = [
  { title: "Saved prizes", href: "/admin/rewards", icon: Gift },
  { title: "Past visits", href: "/admin/claims", icon: History },
  { title: "Quest ideas", href: "/admin/template-library", icon: FileStack },
  { title: "Promotions", href: "/admin/promote", icon: Megaphone },
  { title: "Plan and payment", href: "/admin/billing", icon: CreditCard },
  { title: "Reports", href: "/admin/analytics", icon: BarChart3 },
  { title: "Messages", href: "/admin/inbox", icon: Inbox },
];

const MERCHANT_ROW =
  "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-base transition-colors";

function MerchantSidebar({ user }: { user: UserProfile }) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const handleSignOut = useSignOut();
  const close = () => setOpenMobile(false);

  const link = ({ title, href, icon: Icon }: NavItem) => {
    const active = isActive(pathname, href);
    return (
      <Link
        key={href}
        href={href}
        onClick={close}
        aria-current={active ? "page" : undefined}
        className={cn(
          MERCHANT_ROW,
          active ? "bg-red-600 font-semibold text-white" : "text-zinc-100 hover:bg-zinc-800"
        )}
      >
        <Icon className="size-6 shrink-0" />
        <span className="min-w-0 break-words">{title}</span>
      </Link>
    );
  };

  return (
    <Sidebar className="border-zinc-800 bg-black">
      <SidebarHeader className="border-b border-zinc-800/60 p-4">
        <Link href="/admin" onClick={close} className="block w-fit">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="TravelTomo" className="h-10 w-auto" />
        </Link>
      </SidebarHeader>

      <SidebarContent className="p-3">
        <nav aria-label="Menu" className="space-y-1">
          {MERCHANT_MENU.map(link)}
          <MoreOptions title="More" className="my-3">
            <div className="-mx-3 space-y-1">{MERCHANT_MORE.map(link)}</div>
          </MoreOptions>
          <Link
            href="/help"
            onClick={close}
            className={cn(MERCHANT_ROW, "text-zinc-100 hover:bg-zinc-800")}
          >
            <HelpCircle className="size-6 shrink-0" />
            Help
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            className={cn(MERCHANT_ROW, "text-zinc-100 hover:bg-zinc-800")}
          >
            <LogOut className="size-6 shrink-0" />
            Sign out
          </button>
        </nav>
        {/* Scrolls with the menu, so it never covers Sign out on a small phone. */}
        <p className="px-3 pt-4 text-xs break-words text-zinc-300">Signed in as {user.email}</p>
      </SidebarContent>
    </Sidebar>
  );
}

/**
 * Home and Menu, in words, at the top of the phone screen. Wide screens always
 * show the menu, so there it appears only if the menu was hidden (Ctrl+B).
 */
export function MerchantHeader() {
  const { state, toggleSidebar } = useSidebar();
  return (
    <header
      className={cn(
        "flex shrink-0 items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-950 px-4 py-2 print:hidden",
        state === "expanded" && "md:hidden"
      )}
    >
      <Link
        href="/admin"
        data-slot="button"
        className={cn(buttonVariants({ variant: "ghost" }), "h-12 gap-2 px-3 text-base font-semibold text-white")}
      >
        <House className="size-6" aria-hidden />
        Home
      </Link>
      <Button
        variant="outline"
        onClick={toggleSidebar}
        className="h-12 gap-2 px-4 text-base font-semibold text-white dark:border-zinc-500"
      >
        <Menu className="size-6" aria-hidden />
        Menu
      </Button>
    </header>
  );
}

function StaffSidebar({ user }: { user: UserProfile }) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const handleSignOut = useSignOut();
  const [query, setQuery] = useState("");
  // On a phone the menu would otherwise stay open over the page just opened.
  const close = () => setOpenMobile(false);

  const roleLabel = user.role === "superadmin" ? "Superadmin" : "Admin";
  const portalLabel = `${roleLabel} Portal`;

  const groups: NavGroup[] = [
    {
      label: "Overview",
      items: [{ title: "Dashboard", href: "/admin", icon: LayoutDashboard }],
    },
    {
      label: "Manage Business",
      items: [
        { title: "Quests", href: "/admin/travel-challenges", icon: Trophy },
        { title: "Stamp Cards", href: "/admin/stamp-cards", icon: Stamp },
        { title: "Counter", href: "/admin/counter", icon: ScanLine },
        { title: "Approve Visits", href: "/admin/completions", icon: CheckCircle2 },
        { title: "Profile", href: "/admin/business", icon: Store },
        { title: "Stop Templates", href: "/admin/template-library", icon: FileStack },
        { title: "Claim History", href: "/admin/claims", icon: History },
        { title: "Promotions", href: "/admin/promote", icon: Megaphone },
        { title: "Rewards", href: "/admin/rewards", icon: Gift },
      ],
    },
    {
      label: "Insights",
      items: [
        { title: "Analytics", href: "/admin/analytics", icon: BarChart3 },
        { title: "Inbox", href: "/admin/inbox", icon: Inbox },
      ],
    },
  ];

  const adminGroup: NavGroup = {
    label: "Administration",
    items: [
      { title: "Users", href: "/admin/manage/users", icon: Users },
      { title: "Business Verification", href: "/admin/manage/businesses", icon: Shield },
      { title: "Quest Reviews", href: "/admin/manage/travel-challenges", icon: ShieldCheck },
      { title: "Challenge Approvals", href: "/admin/manage/challenges", icon: ListChecks },
      { title: "Templates", href: "/admin/templates", icon: FileStack },
      { title: "Merchants", href: "/admin/manage/merchants", icon: Users },
      { title: "Places", href: "/admin/manage/places", icon: MapPin },
      // Superadmin only. Acting as a merchant is a support capability, not a
      // moderation one, so it is not offered to plain admins.
      ...(user.role === "superadmin"
        ? [
            { title: "Platform Overview", href: "/admin/manage/overview", icon: Globe },
            {
              title: "Act as Merchant",
              href: "/admin/manage/act-as",
              icon: UserCog,
            },
          ]
        : []),
    ],
  };

  const allGroups = [...groups, adminGroup];
  const q = query.trim().toLowerCase();
  const filtered = allGroups
    .map((g) => ({
      ...g,
      items: q ? g.items.filter((i) => i.title.toLowerCase().includes(q)) : g.items,
    }))
    .filter((g) => g.items.length > 0);

  return (
    <Sidebar className="border-zinc-800 bg-black">
      <SidebarHeader className="gap-3 border-b border-zinc-800/60 p-4">
        <div className="flex items-center justify-between gap-2">
          <Link href="/admin" onClick={close} className="block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.svg" alt="TravelTomo" className="h-10 w-auto" />
            <p className="mt-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              {portalLabel}
            </p>
          </Link>
          <Link
            href="/admin/travel-challenges/new"
            title="Make a quest"
            onClick={close}
            className="shrink-0 text-red-400 hover:text-red-300"
          >
            <Gift className="h-6 w-6" />
          </Link>
        </div>

        <Link
          href="/admin/travel-challenges/new"
          onClick={close}
          className="block rounded-lg border border-dashed border-red-500/40 bg-red-500/5 px-3 py-1.5 text-center text-[11px] leading-tight text-red-300 hover:bg-red-500/10"
        >
          + Make a quest in 3 steps
        </Link>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            className="w-full rounded-full border border-zinc-800 bg-zinc-900/80 py-2 pl-9 pr-3 text-sm text-white placeholder:text-zinc-500 focus:border-red-500/50 focus:outline-none"
          />
        </div>
      </SidebarHeader>

      <SidebarContent className="px-2 py-2">
        {filtered.map((group) => (
          <div key={group.label} className="px-1 py-1.5">
            <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-600">
              {group.label}
            </p>
            <nav className="space-y-1">
              {group.items.map((item) => {
                const active = isActive(pathname, item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={close}
                    className={`flex items-center gap-3 rounded-full px-3 py-2 text-sm transition-colors ${
                      active
                        ? "bg-red-600 font-medium text-white shadow-sm shadow-red-900/40"
                        : "text-zinc-300 hover:bg-zinc-800/70 hover:text-white"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.title}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
        ))}
        {filtered.length === 0 && (
          <p className="px-4 py-6 text-sm text-zinc-600">No matches.</p>
        )}
      </SidebarContent>

      <SidebarFooter className="border-t border-zinc-800/60 p-2">
        <p className="px-3 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-600">
          General
        </p>
        <nav className="space-y-1">
          <a
            href="/help"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-3 rounded-full px-3 py-2 text-sm text-zinc-300 transition-colors hover:bg-zinc-800/70 hover:text-white"
          >
            <HelpCircle className="h-4 w-4" />
            <span>Help &amp; Support</span>
          </a>
          <button
            onClick={handleSignOut}
            className="flex w-full items-center gap-3 rounded-full px-3 py-2 text-sm text-zinc-300 transition-colors hover:bg-zinc-800/70 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            <span>Log out</span>
          </button>
        </nav>
        <div className="mt-2 flex items-center gap-3 rounded-xl bg-zinc-900/60 px-3 py-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-red-600 text-base font-bold text-white">
            {(user.display_name ?? user.email)?.[0]?.toUpperCase() ?? "?"}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">
              {user.display_name ?? roleLabel}
            </p>
            <p className="truncate text-[11px] text-zinc-500">{user.email}</p>
            <span className="mt-1 inline-block rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-red-300">
              {roleLabel}
            </span>
          </div>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
