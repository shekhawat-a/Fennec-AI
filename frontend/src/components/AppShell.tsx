"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  BadgeCheck,
  BarChart3,
  GraduationCap,
  LayoutGrid,
  LogOut,
  Menu,
  Network,
  Target,
  Users,
  Video,
  X,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { checkHealth } from "@/lib/api";
import type { UserRole } from "@/types/skillproof";

interface NavItem {
  href: string;
  label: string;
}

interface WorkspaceTabItem {
  key: string;
  href: string;
  label: string;
  icon: LucideIcon;
  isActive: (pathname: string, tab: string | null) => boolean;
}

const LOGGED_OUT_NAV: NavItem[] = [
  { href: "/#platform", label: "Platform" },
  { href: "/#how-it-works", label: "Solutions" },
  { href: "/#roles", label: "Portals" },
  { href: "/#faq", label: "FAQ" },
];

const WORKSPACE_TABS: Record<UserRole, WorkspaceTabItem[]> = {
  student: [
    {
      key: "student-portfolio",
      href: "/student",
      label: "Proof Portfolio",
      icon: LayoutGrid,
      isActive: (pathname, tab) => pathname === "/student" && tab !== "graph",
    },
    {
      key: "student-graph",
      href: "/student?tab=graph",
      label: "3D Skill Graph",
      icon: Network,
      isActive: (pathname, tab) => pathname === "/student" && tab === "graph",
    },
    {
      key: "student-interview",
      href: "/interview",
      label: "Voice Arena",
      icon: Video,
      isActive: (pathname) => pathname.startsWith("/interview"),
    },
  ],
  recruiter: [
    {
      key: "recruiter-ledger",
      href: "/recruiter",
      label: "Talent Ledger",
      icon: Users,
      isActive: (pathname, tab) =>
        (pathname === "/recruiter" && !tab) ||
        pathname.startsWith("/recruiter/"),
    },
    {
      key: "recruiter-shortlist",
      href: "/recruiter?tab=shortlist",
      label: "Verified Shortlist",
      icon: BadgeCheck,
      isActive: (pathname, tab) =>
        pathname === "/recruiter" && tab === "shortlist",
    },
    {
      key: "recruiter-analytics",
      href: "/recruiter?tab=analytics",
      label: "Hiring Analytics",
      icon: BarChart3,
      isActive: (pathname, tab) =>
        pathname === "/recruiter" && tab === "analytics",
    },
  ],
  university: [
    {
      key: "university-overview",
      href: "/university",
      label: "Campus Overview",
      icon: GraduationCap,
      isActive: (pathname, tab) => pathname === "/university" && !tab,
    },
    {
      key: "university-gaps",
      href: "/university?tab=gaps",
      label: "Curriculum Gaps",
      icon: AlertTriangle,
      isActive: (pathname, tab) =>
        pathname === "/university" && tab === "gaps",
    },
    {
      key: "university-benchmarks",
      href: "/university?tab=benchmarks",
      label: "Industry Benchmarks",
      icon: Target,
      isActive: (pathname, tab) =>
        pathname === "/university" && tab === "benchmarks",
    },
  ],
};

function resolveWorkspaceHref(
  role: UserRole,
  tabKey: string,
  baseHref: string,
  candidateId: string | null
): string {
  if (role !== "student" || !candidateId) return baseHref;
  const encoded = encodeURIComponent(candidateId);
  if (tabKey === "student-portfolio") return `/student?candidateId=${encoded}`;
  if (tabKey === "student-graph") {
    return `/student?tab=graph&candidateId=${encoded}`;
  }
  if (tabKey === "student-interview") {
    return `/interview?candidateId=${encoded}`;
  }
  return baseHref;
}

const ROLE_BADGE_CLASS: Record<UserRole, string> = {
  student:
    "border-[#A78BFA]/35 bg-[#6D28D9]/30 text-[#E9D5FF]",
  recruiter:
    "border-[#FF7139]/40 bg-[#FF5C1C]/20 text-[#FFB08E]",
  university:
    "border-emerald-400/35 bg-emerald-500/20 text-emerald-300",
};

function WorkspaceNavLinks({
  role,
  variant,
  onNavigate,
}: {
  role: UserRole;
  variant: "desktop" | "mobile";
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tab = searchParams.get("tab");
  const candidateId = searchParams.get("candidateId")?.trim() || null;
  const tabs = WORKSPACE_TABS[role] ?? [];

  if (variant === "mobile") {
    return (
      <>
        {tabs.map((item) => {
          const active = item.isActive(pathname, tab);
          const Icon = item.icon;
          const href = resolveWorkspaceHref(
            role,
            item.key,
            item.href,
            candidateId
          );
          return (
            <Link
              key={item.key}
              href={href}
              onClick={onNavigate}
              className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm transition-colors ${
                active
                  ? "border-white/[0.16] bg-white/[0.12] font-semibold text-white shadow-[0_0_20px_-6px_rgba(109,40,217,0.65)]"
                  : "border-transparent font-medium text-[#B8B0C8] hover:border-white/[0.10] hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-[15px] w-[15px] shrink-0" strokeWidth={2} />
                <span>{item.label}</span>
              </span>
              {active ? (
                <span className="h-2 w-2 rounded-full bg-[#A78BFA]" />
              ) : null}
            </Link>
          );
        })}
      </>
    );
  }

  return (
    <nav
      aria-label="Workspace navigation"
      className="hidden items-center gap-1 md:flex"
    >
      {tabs.map((item) => {
        const active = item.isActive(pathname, tab);
        const Icon = item.icon;
        const href = resolveWorkspaceHref(
          role,
          item.key,
          item.href,
          candidateId
        );
        return (
          <Link
            key={item.key}
            href={href}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              active
                ? "border-white/[0.14] bg-white/[0.12] font-semibold text-white shadow-[0_0_22px_-6px_rgba(109,40,217,0.6)]"
                : "border-transparent font-medium text-[#B8B0C8] hover:bg-white/[0.07] hover:text-white"
            }`}
          >
            <Icon
              className={`h-[15px] w-[15px] shrink-0 ${
                active ? "text-[#C4B5FD]" : ""
              }`}
              strokeWidth={2}
            />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function WorkspaceNavSkeleton({ variant }: { variant: "desktop" | "mobile" }) {
  if (variant === "mobile") {
    return (
      <div className="space-y-1.5">
        <div className="h-10 w-full animate-pulse rounded-xl bg-white/[0.08]" />
        <div className="h-10 w-full animate-pulse rounded-xl bg-white/[0.08]" />
        <div className="h-10 w-full animate-pulse rounded-xl bg-white/[0.08]" />
      </div>
    );
  }
  return (
    <div className="hidden items-center gap-1.5 md:flex">
      <div className="h-8 w-28 animate-pulse rounded-full bg-white/[0.08]" />
      <div className="h-8 w-28 animate-pulse rounded-full bg-white/[0.08]" />
      <div className="h-8 w-24 animate-pulse rounded-full bg-white/[0.08]" />
    </div>
  );
}

type ApiStatus = "checking" | "online" | "offline";

async function fetchApiHealthStatus(
  signal?: AbortSignal
): Promise<"online" | "offline" | null> {
  try {
    const res = await checkHealth(signal);
    if (signal?.aborted) return null;
    return res.status === "ok" ? "online" : "offline";
  } catch (err) {
    if (signal?.aborted) return null;
    if (err instanceof DOMException && err.name === "AbortError") return null;
    return "offline";
  }
}

function BrandEmblem({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id="skillproof-emblem-grad"
          x1="2"
          y1="2"
          x2="34"
          y2="34"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#6D28D9" />
          <stop offset="100%" stopColor="#FF5C1C" />
        </linearGradient>
      </defs>
      <rect
        x="2"
        y="2"
        width="32"
        height="32"
        rx="10"
        fill="url(#skillproof-emblem-grad)"
      />
      <path
        d="M18 8.5L25.5 11.8V17.4C25.5 22.1 22.3 25.9 18 27.5C13.7 25.9 10.5 22.1 10.5 17.4V11.8L18 8.5Z"
        stroke="white"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path
        d="M14.8 18.1L17.1 20.4L21.6 15.6"
        stroke="white"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isLoading: authLoading, logout, defaultRouteForRole } = useAuth();
  const brandHref = user ? defaultRouteForRole(user.role) : "/";
  const loggedOutNavItems = React.useMemo(() => {
    if (user) return [];
    if (
      authLoading &&
      pathname !== "/" &&
      pathname !== "/login" &&
      pathname !== "/signup"
    ) {
      return [];
    }
    return LOGGED_OUT_NAV;
  }, [user, authLoading, pathname]);
  const [mobileOpenPath, setMobileOpenPath] = React.useState<string | null>(
    null
  );
  const mobileOpen = mobileOpenPath === pathname;
  const setMobileOpen = React.useCallback(
    (open: boolean) => {
      setMobileOpenPath(open ? pathname : null);
    },
    [pathname]
  );
  const [apiStatus, setApiStatus] = React.useState<ApiStatus>("checking");
  const [isRetryingHealth, setIsRetryingHealth] = React.useState(false);
  const [demoBannerDismissed, setDemoBannerDismissed] = React.useState(false);

  React.useEffect(() => {
    const controller = new AbortController();

    const poll = async () => {
      const nextStatus = await fetchApiHealthStatus(controller.signal);
      if (nextStatus !== null) {
        setApiStatus(nextStatus);
      }
    };

    void poll();
    const intervalId = window.setInterval(() => {
      void poll();
    }, 30000);

    return () => {
      controller.abort();
      window.clearInterval(intervalId);
    };
  }, []);

  const handleRetryHealth = React.useCallback(async () => {
    setIsRetryingHealth(true);
    try {
      const nextStatus = await fetchApiHealthStatus();
      if (nextStatus !== null) {
        setApiStatus(nextStatus);
      }
    } finally {
      setIsRetryingHealth(false);
    }
  }, []);

  React.useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpenPath(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const handleSignOut = React.useCallback(() => {
    logout();
    setMobileOpenPath(null);
    router.push("/");
  }, [logout, router]);

  const isActiveRoute = (href: string) => {
    if (href.startsWith("/#")) return false;
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const userInitial = React.useMemo(() => {
    if (!user?.full_name) return "U";
    return user.full_name.trim().charAt(0).toUpperCase() || "U";
  }, [user]);

  const isAuthRoute = pathname === "/login" || pathname === "/signup";
  const isFullBleedRoute = pathname === "/" || isAuthRoute;
  const isObsidianHeader = Boolean(user) || pathname !== "/";

  if (isAuthRoute) {
    return <div className="min-h-screen w-full">{children}</div>;
  }

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-primary">
      <header
        className={`sticky top-0 z-40 w-full backdrop-blur-md ${
          isObsidianHeader
            ? "border-b border-white/[0.08] bg-[#0B0714]/95 text-white"
            : "border-b border-[#EAE4F5] bg-white/95 text-primary"
        }`}
      >
        <div
          className={`mx-auto flex h-[70px] w-full max-w-[1720px] items-center gap-4 px-4 sm:px-6 lg:px-10 xl:px-12 ${
            user ? "" : "justify-between"
          }`}
        >
          {/* Left: Brand Mark (+ Role-Scoped Workspace Tabs when signed in) */}
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href={brandHref}
              className="flex shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
            >
              <BrandEmblem className="h-9 w-9 shrink-0 shadow-sm" />
              <div className="flex items-baseline gap-1.5">
                <span
                  className={`font-display text-xl font-extrabold tracking-tight ${
                    isObsidianHeader ? "text-white" : "text-primary"
                  }`}
                >
                  SkillProof
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                    isObsidianHeader
                      ? "border border-[#A78BFA]/30 bg-[#6D28D9]/25 text-[#DDD6FE]"
                      : "bg-purple/10 text-purple"
                  }`}
                >
                  AI
                </span>
              </div>
            </Link>

            {user ? (
              <>
                <span
                  aria-hidden="true"
                  className={`hidden h-5 w-px shrink-0 md:block ${
                    isObsidianHeader
                      ? "bg-white/[0.14]"
                      : "bg-[var(--border-hairline)]"
                  }`}
                />
                <React.Suspense
                  fallback={<WorkspaceNavSkeleton variant="desktop" />}
                >
                  <WorkspaceNavLinks role={user.role} variant="desktop" />
                </React.Suspense>
              </>
            ) : null}
          </div>

          {/* Center: Public Marketing Navigation Links (Logged-out only) */}
          {!user ? (
            <nav
              aria-label="Primary navigation"
              className="hidden items-center gap-1 md:flex"
            >
              {loggedOutNavItems.map((item) => {
                const active = isActiveRoute(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`relative rounded-full px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                      isObsidianHeader
                        ? active
                          ? "text-white"
                          : "text-[#B8B0C8] hover:bg-white/[0.07] hover:text-white"
                        : active
                        ? "text-purple"
                        : "text-primary hover:bg-surface hover:text-purple"
                    }`}
                  >
                    <span className="relative z-10">{item.label}</span>
                    {active ? (
                      <motion.span
                        layoutId="nav-active-underline"
                        transition={{
                          type: "spring",
                          stiffness: 440,
                          damping: 36,
                        }}
                        className="absolute inset-0 rounded-full border border-purple/25 bg-purple/10"
                      />
                    ) : null}
                  </Link>
                );
              })}
            </nav>
          ) : null}

          {/* Right: Auth Controls & Mobile Drawer Trigger */}
          <div
            className={`flex items-center gap-2 ${
              user ? "ml-auto shrink-0" : "gap-2.5"
            }`}
          >
            {!authLoading ? (
              user ? (
                <div className="hidden items-center gap-2 md:flex">
                  <div className="inline-flex h-9 items-center gap-2 rounded-full border border-white/[0.10] bg-white/[0.07] pl-1.5 pr-3 text-white">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-[#6D28D9] to-[#FF5C1C] text-xs font-bold text-white">
                      {userInitial}
                    </span>
                    <span className="hidden max-w-[120px] truncate text-xs font-semibold text-white xl:inline">
                      {user.full_name}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                        ROLE_BADGE_CLASS[user.role]
                      }`}
                    >
                      {user.role}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    aria-label="Sign Out"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.06] px-3 text-xs font-semibold text-[#D4CBE8] transition-colors hover:border-white/25 hover:bg-white/[0.12] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:px-3.5"
                  >
                    <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span className="hidden lg:inline">Sign Out</span>
                  </button>
                </div>
              ) : (
                <div className="hidden items-center gap-2 md:flex">
                  <Link
                    href="/login"
                    className={`inline-flex h-9 items-center rounded-lg px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                      isObsidianHeader
                        ? "text-[#D4CBE8] hover:bg-white/[0.08] hover:text-white"
                        : "text-secondary hover:bg-surface hover:text-primary"
                    }`}
                  >
                    Log In
                  </Link>
                  <Link
                    href="/signup"
                    className="inline-flex h-9 items-center justify-center rounded-lg bg-[#FF5C1C] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#E5490B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF5C1C]"
                  >
                    Get Started
                  </Link>
                </div>
              )
            ) : null}

            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-full border md:hidden ${
                isObsidianHeader
                  ? "border-white/[0.12] bg-white/[0.07] text-[#D4CBE8] hover:text-white"
                  : "border-hairline bg-surface text-secondary hover:text-primary"
              }`}
            >
              <Menu className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </header>

      {user && user.is_demo === true && !demoBannerDismissed ? (
        <div
          role="status"
          className="border-b border-[#6D28D9]/40 bg-[#1B1233] px-4 py-1.5 text-xs text-[#E9D5FF]"
        >
          <div className="mx-auto flex w-full max-w-[1720px] flex-wrap items-center justify-between gap-2 sm:px-2 lg:px-6 xl:px-8">
            <div className="flex min-w-0 items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#A78BFA]" />
              <span className="truncate sm:whitespace-normal">
                Interactive Demo Sandbox — Viewing isolated seeded showcase data. Sign up for a real account to manage live candidates &amp; hiring drives.
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Link
                href="/signup"
                className="inline-flex items-center rounded-md border border-[#A78BFA]/35 bg-[#6D28D9]/30 px-2.5 py-0.5 text-[11px] font-semibold text-white transition-colors hover:border-[#A78BFA]/60 hover:bg-[#6D28D9]"
              >
                Create Real Account
              </Link>
              <button
                type="button"
                onClick={() => setDemoBannerDismissed(true)}
                aria-label="Dismiss demo sandbox notice"
                className="inline-flex h-5 w-5 items-center justify-center rounded text-[#E9D5FF]/75 transition-colors hover:bg-white/[0.10] hover:text-white"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {apiStatus === "offline" ? (
        <div
          role="status"
          aria-live="polite"
          className="bg-[#FFFBEB] border-b border-[#FDE68A] text-[#92400E] text-xs font-medium py-2 px-4"
        >
          <div className="mx-auto flex w-full max-w-[1720px] items-center justify-between gap-3 sm:px-2 lg:px-6 xl:px-8">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
              <span>Backend service unreachable — attempting to reconnect...</span>
            </span>
            <button
              type="button"
              onClick={handleRetryHealth}
              disabled={isRetryingHealth}
              className="shrink-0 rounded-md border border-[#F59E0B]/40 bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold text-[#92400E] transition-colors hover:bg-white disabled:opacity-60"
            >
              {isRetryingHealth ? "Retrying..." : "Retry"}
            </button>
          </div>
        </div>
      ) : null}

      {/* Mobile slide-over drawer */}
      <AnimatePresence>
        {mobileOpen ? (
          <div className="fixed inset-0 z-50 md:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-[#211138]/40 backdrop-blur-xs"
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              aria-label="Mobile navigation drawer"
              className="fixed inset-y-0 right-0 flex w-72 flex-col border-l border-white/[0.10] bg-[#0B0714] p-5 text-white shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-white/[0.10] pb-4">
                <div className="flex items-center gap-2">
                  <BrandEmblem className="h-7 w-7" />
                  <span className="font-display text-lg font-extrabold text-white">
                    SkillProof
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close navigation menu"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.12] bg-white/[0.06] text-[#D4CBE8] hover:text-white"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>

              <nav className="mt-5 flex flex-col gap-1.5">
                {user ? (
                  <React.Suspense
                    fallback={<WorkspaceNavSkeleton variant="mobile" />}
                  >
                    <WorkspaceNavLinks
                      role={user.role}
                      variant="mobile"
                      onNavigate={() => setMobileOpen(false)}
                    />
                  </React.Suspense>
                ) : (
                  loggedOutNavItems.map((item) => {
                    const active = isActiveRoute(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm font-semibold ${
                          active
                            ? "border-white/[0.16] bg-white/[0.12] text-white"
                            : "border-transparent text-[#B8B0C8] hover:border-white/[0.10] hover:bg-white/[0.06] hover:text-white"
                        }`}
                      >
                        <span>{item.label}</span>
                        {active ? (
                          <span className="h-2 w-2 rounded-full bg-[#A78BFA]" />
                        ) : null}
                      </Link>
                    );
                  })
                )}
              </nav>

              {!authLoading ? (
                <div className="mt-5 border-t border-white/[0.10] pt-4">
                  {user ? (
                    <div className="space-y-3">
                      <div className="rounded-xl border border-white/[0.10] bg-white/[0.06] p-3">
                        <div className="flex items-center gap-2.5">
                          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#6D28D9] to-[#FF5C1C] text-xs font-bold text-white">
                            {userInitial}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-white">
                              {user.full_name}
                            </div>
                            <div className="truncate font-mono text-[10px] text-[#B8B0C8]">
                              {user.email}
                            </div>
                          </div>
                        </div>
                        <div className="mt-2.5 flex items-center justify-between">
                          <span className="text-[11px] text-[#B8B0C8]">Role Scope</span>
                          <span
                            className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                              ROLE_BADGE_CLASS[user.role]
                            }`}
                          >
                            {user.role}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.07] px-3 py-2 text-xs font-semibold text-white hover:bg-white/[0.14]"
                      >
                        <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      <Link
                        href="/login"
                        onClick={() => setMobileOpen(false)}
                        className="inline-flex items-center justify-center rounded-lg border border-white/[0.14] bg-white/[0.07] px-3 py-2 text-xs font-semibold text-white hover:bg-white/[0.14]"
                      >
                        Log In
                      </Link>
                      <Link
                        href="/signup"
                        onClick={() => setMobileOpen(false)}
                        className="inline-flex items-center justify-center rounded-lg bg-[#FF5C1C] px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#E5490B]"
                      >
                        Get Started
                      </Link>
                    </div>
                  )}
                </div>
              ) : null}
            </motion.aside>
          </div>
        ) : null}
      </AnimatePresence>

      <main className="flex-1">
        <div
          className={
            isFullBleedRoute
              ? "w-full max-w-none p-0"
              : "mx-auto w-full max-w-[1720px] px-4 py-6 sm:px-6 lg:px-10 xl:px-12"
          }
        >
          {children}
        </div>
      </main>

      {pathname !== "/" ? (
        <footer className="border-t border-hairline bg-surface">
          <div className="mx-auto flex w-full max-w-[1720px] flex-col gap-2 px-4 py-4 font-mono text-[11px] text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-10 xl:px-12">
            <span>
              SKILLPROOF AI · ENTERPRISE SKILLS &amp; PROOF INTELLIGENCE
            </span>
            <span className="tabular-nums">
              PROTOCOL: RESUME → GITHUB COMMIT PROOF → LIVE AI INTERROGATION
            </span>
          </div>
        </footer>
      ) : null}
    </div>
  );
}
