import * as React from "react";
import {
  AlertTriangle,
  FileSearch,
  RefreshCw,
  type LucideIcon,
} from "lucide-react";

interface LoadingSkeletonProps {
  rows?: number;
  variant?: "card" | "ledger" | "table";
  className?: string;
}

export function LoadingSkeleton({
  rows = 3,
  variant = "card",
  className = "",
}: LoadingSkeletonProps) {
  if (variant === "ledger") {
    return (
      <div
        role="status"
        aria-label="Loading telemetry"
        className={`saas-card divide-y divide-hairline overflow-hidden ${className}`}
      >
        {Array.from({ length: rows }).map((_, index) => (
          <div
            key={index}
            className="flex items-center justify-between gap-4 px-5 py-4"
          >
            <div className="space-y-2">
              <div className="h-2.5 w-24 animate-pulse rounded-full bg-subtle" />
              <div className="h-3.5 w-40 animate-pulse rounded-full bg-subtle" />
            </div>
            <div className="h-6 w-16 animate-pulse rounded-full bg-subtle" />
          </div>
        ))}
      </div>
    );
  }

  if (variant === "table") {
    return (
      <div
        role="status"
        aria-label="Loading records"
        className={`saas-card divide-y divide-hairline overflow-hidden ${className}`}
      >
        <div className="flex items-center justify-between bg-surface px-5 py-3">
          <div className="h-3 w-32 animate-pulse rounded-full bg-hairline" />
          <div className="h-3 w-24 animate-pulse rounded-full bg-hairline" />
        </div>
        {Array.from({ length: rows }).map((_, index) => (
          <div
            key={index}
            className="grid grid-cols-3 items-center gap-4 px-5 py-3.5"
          >
            <div className="h-3.5 w-3/4 animate-pulse rounded-full bg-subtle" />
            <div className="h-3.5 w-1/2 animate-pulse rounded-full bg-subtle" />
            <div className="ml-auto h-3.5 w-16 animate-pulse rounded-full bg-subtle" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-label="Loading content"
      className={`saas-card space-y-3.5 p-5 sm:p-6 ${className}`}
    >
      <div className="h-3 w-28 animate-pulse rounded-full bg-subtle" />
      <div className="h-5 w-2/3 animate-pulse rounded-full bg-subtle" />
      <div className="space-y-2.5 pt-1">
        {Array.from({ length: rows }).map((_, index) => (
          <div
            key={index}
            className="h-3 animate-pulse rounded-full bg-subtle"
            style={{ width: `${Math.max(45, 95 - index * 14)}%` }}
          />
        ))}
      </div>
    </div>
  );
}

interface EmptyStateProps {
  icon?: LucideIcon;
  eyebrow?: string;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  icon: Icon = FileSearch,
  eyebrow = "NO RECORDS INDEXED",
  title,
  description,
  action,
  className = "",
}: EmptyStateProps) {
  return (
    <div
      className={`saas-card flex flex-col items-start justify-center p-6 sm:p-8 ${className}`}
    >
      <div className="mb-4 flex items-center gap-2.5">
        <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-purple/25 bg-purple/10 text-purple">
          <Icon className="h-4 w-4" strokeWidth={2} />
        </span>
        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-purple">
          {eyebrow}
        </span>
      </div>
      <h3 className="font-display text-2xl font-bold leading-tight tracking-tight text-primary">
        {title}
      </h3>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-secondary">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

interface ErrorBannerProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

export function ErrorBanner({
  title = "Backend Telemetry Unavailable",
  message,
  onRetry,
  retryLabel = "Retry",
  className = "",
}: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className={`saas-card flex flex-col justify-between gap-3 border-flag/40 bg-flag/5 p-4 sm:flex-row sm:items-center ${className}`}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-flag/30 bg-flag/10 text-flag">
          <AlertTriangle className="h-4 w-4" strokeWidth={2} />
        </span>
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-flag">
              {title}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-secondary">{message}</p>
        </div>
      </div>

      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-hairline bg-elevated px-3.5 py-2 font-mono text-xs font-semibold text-primary hover:border-purple/40 hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:self-center"
        >
          <RefreshCw className="h-3.5 w-3.5 text-purple" strokeWidth={2} />
          {retryLabel}
        </button>
      ) : null}
    </div>
  );
}
