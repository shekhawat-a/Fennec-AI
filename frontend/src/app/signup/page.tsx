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

interface RoleOption {
  role: UserRole;
  title: string;
  caption: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

const ROLE_OPTIONS: RoleOption[] = [
  {
    role: "student",
    title: "Student",
    caption:
      "Upload resumes, verify GitHub commits, explore your 3D skill graph, and defend skills in the Voice Arena.",
    icon: UserCheck,
  },
  {
    role: "recruiter",
    title: "Recruiter",
    caption:
      "Audit candidates in the Truth Filter, inspect 3D proof graphs, and replay interrogation verdicts.",
    icon: SearchCheck,
  },
  {
    role: "university",
    title: "University",
    caption:
      "Benchmark syllabi against market demand, ingest job postings, and export modernization proposals.",
    icon: GraduationCap,
  },
];

function parseInitialRole(raw: string | null): UserRole {
  if (raw === "recruiter" || raw === "university" || raw === "student") {
    return raw;
  }
  return "student";
}

function SignupFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialRole = parseInitialRole(searchParams.get("role"));
  const { user, isLoading, signup, defaultRouteForRole } = useAuth();

  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [role, setRole] = React.useState<UserRole>(initialRole);
  const [organization, setOrganization] = React.useState("");
  const [validationError, setValidationError] = React.useState<string | null>(
    null
  );
  const [apiError, setApiError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (!isLoading && user) {
      router.replace(defaultRouteForRole(user.role));
    }
  }, [isLoading, user, router, defaultRouteForRole]);

  const selectedRoleOption =
    ROLE_OPTIONS.find((item) => item.role === role) ?? ROLE_OPTIONS[0];

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationError(null);
    setApiError(null);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedOrg = organization.trim();

    if (!trimmedName) {
      setValidationError("Full name is required.");
      return;
    }
    if (
      !trimmedEmail ||
      !trimmedEmail.includes("@") ||
      !trimmedEmail.split("@")[1]?.includes(".")
    ) {
      setValidationError("Enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setValidationError("Password must be at least 6 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const created = await signup({
        full_name: trimmedName,
        email: trimmedEmail,
        password,
        role,
        organization: trimmedOrg || null,
      });
      router.replace(defaultRouteForRole(created.role));
    } catch (err) {
      setApiError(
        err instanceof Error ? err.message : "Unable to create account."
      );
    } finally {
      setSubmitting(false);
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
        <div className="w-full max-w-[940px]">
          <LoadingSkeleton variant="card" rows={6} />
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
      <div className="grid w-full max-w-[940px] grid-cols-1 overflow-hidden rounded-[24px] border border-[#E8E2F4]/90 bg-white shadow-[0_24px_60px_-15px_rgba(109,40,217,0.12)] md:grid-cols-12">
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
              Create your account
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#5B546B]">
              Launch your role-isolated SkillProof workspace in seconds.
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
              title="Registration Failed"
              message={apiError}
            />
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {/* Compact 3-Tab Role Selector */}
            <div>
              <div
                role="radiogroup"
                aria-label="Account role"
                className="grid grid-cols-3 gap-1 rounded-xl bg-[#F6F3FC] p-1"
              >
                {ROLE_OPTIONS.map((option) => {
                  const Icon = option.icon;
                  const active = role === option.role;
                  return (
                    <button
                      key={option.role}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={submitting}
                      onClick={() => setRole(option.role)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-all sm:text-sm ${
                        active
                          ? "bg-white text-[#6D28D9] shadow-xs"
                          : "text-[#5B546B] hover:text-[#1A1423]"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                      <span>{option.title}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-[#6E667D]">
                {selectedRoleOption.caption}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="signup-name"
                  className="block text-sm font-semibold text-[#1A1423]"
                >
                  Full Name
                </label>
                <input
                  id="signup-name"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Aarav Sharma"
                  disabled={submitting}
                  className="mt-1.5 w-full rounded-xl border border-[#E5E0F0] bg-white px-4 py-3 text-sm text-[#1A1423] placeholder:text-[#9D95AD] focus:border-[#6D28D9] focus:ring-2 focus:ring-[#6D28D9]/15 focus:outline-none disabled:opacity-60"
                />
              </div>

              <div>
                <label
                  htmlFor="signup-org"
                  className="block text-sm font-semibold text-[#1A1423]"
                >
                  Organization{" "}
                  <span className="font-normal text-[#6E667D]">(Optional)</span>
                </label>
                <input
                  id="signup-org"
                  type="text"
                  autoComplete="organization"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder="IIT Delhi / Acme"
                  disabled={submitting}
                  className="mt-1.5 w-full rounded-xl border border-[#E5E0F0] bg-white px-4 py-3 text-sm text-[#1A1423] placeholder:text-[#9D95AD] focus:border-[#6D28D9] focus:ring-2 focus:ring-[#6D28D9]/15 focus:outline-none disabled:opacity-60"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="signup-email"
                className="block text-sm font-semibold text-[#1A1423]"
              >
                Email
              </label>
              <input
                id="signup-email"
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
                htmlFor="signup-password"
                className="block text-sm font-semibold text-[#1A1423]"
              >
                Password{" "}
                <span className="font-normal text-[#6E667D]">(Min 6 chars)</span>
              </label>
              <input
                id="signup-password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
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
              {submitting ? "Creating account..." : "Create account"}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-[#5B546B]">
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-semibold text-[#6D28D9] hover:underline"
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default function SignupPage() {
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
          <div className="w-full max-w-[940px]">
            <LoadingSkeleton variant="card" rows={6} />
          </div>
        </div>
      }
    >
      <SignupFormContent />
    </Suspense>
  );
}
