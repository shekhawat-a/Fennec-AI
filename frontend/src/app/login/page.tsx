"use client";

import * as React from "react";
import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  GitBranch,
  GraduationCap,
  Network,
  SearchCheck,
  ShieldCheck,
  UserCheck,
  Video,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";
import type { UserRole } from "@/types/skillproof";

interface DemoAccount {
  role: UserRole;
  label: string;
  email: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    role: "student",
    label: "Student",
    email: "student@skillproof.dev",
    icon: UserCheck,
  },
  {
    role: "recruiter",
    label: "Recruiter",
    email: "recruiter@skillproof.dev",
    icon: SearchCheck,
  },
  {
    role: "university",
    label: "University",
    email: "university@skillproof.dev",
    icon: GraduationCap,
  },
];

const DEMO_PASSWORD = "SkillProof123!";

function isSafeInternalPath(path: string | null): path is string {
  return Boolean(path && path.startsWith("/") && !path.startsWith("//"));
}

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = searchParams.get("next");
  const { user, isLoading, login, defaultRouteForRole } = useAuth();

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [validationError, setValidationError] = React.useState<string | null>(
    null
  );
  const [apiError, setApiError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [activeDemoRole, setActiveDemoRole] = React.useState<UserRole | null>(
    null
  );

  React.useEffect(() => {
    if (!isLoading && user) {
      router.replace(defaultRouteForRole(user.role));
    }
  }, [isLoading, user, router, defaultRouteForRole]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationError(null);
    setApiError(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setValidationError("Enter a valid email address.");
      return;
    }
    if (!password) {
      setValidationError("Enter your account password.");
      return;
    }

    setSubmitting(true);
    try {
      const signedIn = await login({ email: trimmedEmail, password });
      const target = isSafeInternalPath(nextParam)
        ? nextParam
        : defaultRouteForRole(signedIn.role);
      router.replace(target);
    } catch (err) {
      setApiError(
        err instanceof Error ? err.message : "Authentication failed."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async (account: DemoAccount) => {
    setValidationError(null);
    setApiError(null);
    setActiveDemoRole(account.role);
    setSubmitting(true);
    try {
      const signedIn = await login({
        email: account.email,
        password: DEMO_PASSWORD,
      });
      router.replace(defaultRouteForRole(signedIn.role));
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : "Unable to sign in with demo account."
      );
    } finally {
      setSubmitting(false);
      setActiveDemoRole(null);
    }
  };

  if (isLoading || user) {
    return (
      <div
        className="flex min-h-screen w-full items-center justify-center p-4 sm:p-8"
        style={{
          background:
            "linear-gradient(180deg, #ECE9FF 0%, #F7F5FF 52%, #FFFFFF 100%)",
        }}
      >
        <div className="w-full max-w-[880px]">
          <LoadingSkeleton variant="card" rows={5} />
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex min-h-screen w-full items-center justify-center p-4 sm:p-8"
      style={{
        background:
          "linear-gradient(180deg, #ECE9FF 0%, #F7F5FF 52%, #FFFFFF 100%)",
      }}
    >
      <div className="grid w-full max-w-[880px] grid-cols-1 overflow-hidden rounded-[24px] border border-[#E8E2F4]/90 bg-white shadow-[0_24px_60px_-15px_rgba(109,40,217,0.12)] md:grid-cols-12">
        {/* Left Welcome Pane — Soft Lavender Gradient Surface */}
        <div
          className="flex flex-col justify-between gap-8 p-8 sm:p-10 md:col-span-5 md:border-r md:border-[#EFEAF8]"
          style={{
            background: "linear-gradient(180deg, #F2EEFF 0%, #FAF9FF 100%)",
          }}
        >
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-3 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#6D28D9]"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#6D28D9] to-[#FF5C1C] text-white shadow-sm">
                <ShieldCheck className="h-5 w-5" strokeWidth={2} />
              </span>
              <span className="font-display text-base font-extrabold tracking-tight text-[#1A1423]">
                SkillProof AI
              </span>
            </Link>

            <h1 className="mt-7 font-display text-2xl font-bold tracking-tight text-[#1A1423] sm:text-[28px]">
              Welcome back!
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#5B546B]">
              Verifying real engineering skills just got easier.
            </p>

            {/* 4 Iconic Pastel Feature Tiles */}
            <div className="mt-6 flex items-center gap-3">
              <div
                title="GitHub Commit Proof"
                aria-label="GitHub Commit Proof"
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]"
              >
                <GitBranch className="h-5 w-5" strokeWidth={2} />
              </div>
              <div
                title="3D Skill Graph"
                aria-label="3D Skill Graph"
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] text-[#4F46E5]"
              >
                <Network className="h-5 w-5" strokeWidth={2} />
              </div>
              <div
                title="Live Voice & Camera Audit"
                aria-label="Live Voice & Camera Audit"
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#FECDD3] bg-[#FFF1F2] text-[#E11D48]"
              >
                <Video className="h-5 w-5" strokeWidth={2} />
              </div>
              <div
                title="HS256 RBAC Isolation"
                aria-label="HS256 RBAC Isolation"
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#FDE68A] bg-[#FFFBEB] text-[#D97706]"
              >
                <ShieldCheck className="h-5 w-5" strokeWidth={2} />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E667D]">
            <Link
              href="/"
              className="font-medium text-[#5B546B] transition-colors hover:text-[#1A1423]"
            >
              ← Back to Home
            </Link>
            <span aria-hidden="true">·</span>
            <span>HS256 JWT Secured</span>
          </div>
        </div>

        {/* Right Form Pane — Pure Crisp White */}
        <div className="flex flex-col justify-center bg-white p-8 sm:p-10 md:col-span-7">
          {apiError ? (
            <ErrorBanner
              className="mb-5"
              title="Authentication Rejected"
              message={apiError}
            />
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="login-email"
                className="block text-sm font-semibold text-[#1A1423]"
              >
                Email
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@organization.edu"
                disabled={submitting}
                className="mt-1.5 w-full rounded-xl border border-[#E5E0F0] bg-white px-4 py-3 text-sm text-[#1A1423] placeholder:text-[#9D95AD] focus:border-[#6D28D9] focus:ring-2 focus:ring-[#6D28D9]/15 focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-sm font-semibold text-[#1A1423]"
              >
                Password
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                disabled={submitting}
                className="mt-1.5 w-full rounded-xl border border-[#E5E0F0] bg-white px-4 py-3 text-sm text-[#1A1423] placeholder:text-[#9D95AD] focus:border-[#6D28D9] focus:ring-2 focus:ring-[#6D28D9]/15 focus:outline-none disabled:opacity-60"
              />
            </div>

            {validationError ? (
              <p role="alert" className="font-mono text-xs font-medium text-flag">
                {validationError}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#FF5C1C] py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#E5490B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF5C1C] disabled:opacity-60"
            >
              {submitting && !activeDemoRole ? "Signing in..." : "Sign in"}
            </button>
          </form>

          {/* Hairline Divider */}
          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-[#EAE4F5]" />
            <span className="text-xs font-medium text-[#6E667D]">
              or quick demo access
            </span>
            <div className="h-px flex-1 bg-[#EAE4F5]" />
          </div>

          {/* 3-Button Quick Demo Access Row */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {DEMO_ACCOUNTS.map((account) => {
              const Icon = account.icon;
              const isBusy = submitting && activeDemoRole === account.role;
              return (
                <button
                  key={account.role}
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleDemoLogin(account)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E2DCF0] bg-white px-3 py-2.5 text-xs font-semibold text-[#1A1423] transition-colors hover:border-[#6D28D9] hover:bg-[#F9F7FD] disabled:opacity-50"
                >
                  <Icon className="h-4 w-4 text-[#6D28D9]" strokeWidth={2} />
                  <span>{isBusy ? "Loading..." : account.label}</span>
                </button>
              );
            })}
          </div>

          <p className="mt-5 text-center text-sm text-[#5B546B]">
            New to SkillProof?{" "}
            <Link
              href="/signup"
              className="font-semibold text-[#6D28D9] hover:underline"
            >
              Sign up
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div
          className="flex min-h-screen w-full items-center justify-center p-4 sm:p-8"
          style={{
            background:
              "linear-gradient(180deg, #ECE9FF 0%, #F7F5FF 52%, #FFFFFF 100%)",
          }}
        >
          <div className="w-full max-w-[880px]">
            <LoadingSkeleton variant="card" rows={5} />
          </div>
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
