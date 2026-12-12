"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight, ShieldAlert } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { LoadingSkeleton } from "@/components/ui/StateViews";
import type { UserRole } from "@/types/skillproof";

interface RoleGuardProps {
  allowedRoles: UserRole[];
  children: React.ReactNode;
}

const ROLE_LABELS: Record<UserRole, string> = {
  student: "Student",
  recruiter: "Recruiter",
  university: "University",
};

export function RoleGuard({ allowedRoles, children }: RoleGuardProps) {
  const { user, isLoading, defaultRouteForRole } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  React.useEffect(() => {
    if (isLoading || user) return;
    const currentPath =
      typeof window !== "undefined"
        ? `${window.location.pathname}${window.location.search}`
        : pathname;
    router.replace(`/login?next=${encodeURIComponent(currentPath || "/")}`);
  }, [isLoading, user, pathname, router]);

  if (isLoading || !user) {
    return (
      <div className="space-y-6">
        <LoadingSkeleton variant="card" rows={2} />
        <LoadingSkeleton variant="ledger" rows={3} />
      </div>
    );
  }

  if (!allowedRoles.includes(user.role)) {
    const homeRoute = defaultRouteForRole(user.role);
    const allowedLabel = allowedRoles
      .map((role) => ROLE_LABELS[role] ?? role)
      .join(" / ");

    return (
      <section
        aria-label="Access restricted"
        className="mx-auto max-w-xl rounded-[8px] border border-hairline bg-surface p-6 sm:p-8"
      >
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-flag/30 bg-flag/10 text-flag">
            <ShieldAlert className="h-4 w-4" strokeWidth={1.75} />
          </span>
          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-flag">
            RBAC POLICY · ACCESS RESTRICTED
          </span>
        </div>

        <h1 className="mt-4 font-serif text-3xl leading-tight tracking-tight text-primary">
          Access Restricted
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-muted">
          You are currently signed in as{" "}
          <span className="font-mono text-xs font-medium text-primary">
            {user.email}
          </span>{" "}
          with role{" "}
          <span className="rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[11px] uppercase text-primary">
            {user.role}
          </span>
          . This workspace is restricted to{" "}
          <span className="font-medium text-primary">{allowedLabel}</span>{" "}
          accounts.
        </p>

        <div className="mt-6 border-t border-hairline pt-5">
          <Link
            href={homeRoute}
            className="inline-flex items-center gap-2 rounded-[6px] border border-primary bg-primary px-4 py-2 text-sm font-medium text-canvas hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span>Return to My Workspace</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
          </Link>
        </div>
      </section>
    );
  }

  return <>{children}</>;
}
