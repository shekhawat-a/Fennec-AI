import * as React from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";

interface RoutePlaceholderProps {
  index: string;
  eyebrow: string;
  title: string;
  description: string;
  endpoints: string[];
  nextHref?: string;
  nextLabel?: string;
}

export function RoutePlaceholder({
  index,
  eyebrow,
  title,
  description,
  endpoints,
  nextHref,
  nextLabel,
}: RoutePlaceholderProps) {
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="rounded-[4px] border border-hairline bg-surface px-2 py-0.5 font-mono text-[11px] text-muted tabular-nums">
              STAGE {index}
            </span>
            <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
              {eyebrow}
            </span>
          </div>
          <h1 className="mt-3 font-serif text-4xl tracking-tight text-primary sm:text-5xl">
            {title}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
            {description}
          </p>
        </div>

        <span className="rounded-[6px] border border-claim/40 bg-claim/10 px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-claim">
          PHASE 5.1 SHELL READY
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
        <div className="rounded-[8px] border border-hairline bg-surface p-6 md:col-span-7">
          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
            MODULE STATUS
          </span>
          <h2 className="mt-2 font-serif text-2xl text-primary">
            Typed Contracts &amp; Shell Wired
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            This workspace route is mounted inside the Forensic Editorial
            AppShell with dual-theme tokens and 1:1 TypeScript contracts. The
            interactive domain workspace for this stage will be built in the
            subsequent phase.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-[6px] border border-hairline bg-subtle px-3.5 py-2 text-xs font-medium text-primary hover:border-primary/30"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Back to Overview</span>
            </Link>
            {nextHref && nextLabel ? (
              <Link
                href={nextHref}
                className="inline-flex items-center gap-2 rounded-[6px] border border-primary bg-primary px-3.5 py-2 text-xs font-medium text-canvas hover:opacity-90"
              >
                <span>{nextLabel}</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Link>
            ) : null}
          </div>
        </div>

        <div className="rounded-[8px] border border-hairline bg-surface p-6 md:col-span-5">
          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
            BOUND API ENDPOINTS
          </span>
          <ul className="mt-3 divide-y divide-hairline border-t border-hairline">
            {endpoints.map((ep) => (
              <li
                key={ep}
                className="py-2.5 font-mono text-xs text-primary break-all"
              >
                {ep}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
