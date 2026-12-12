import { useId } from "react";

type FennecLogoVariant = "color" | "light" | "dark";

interface FennecLogoProps {
  variant?: FennecLogoVariant;
  showWordmark?: boolean;
  showAiTag?: boolean;
  size?: number;
  className?: string;
}

export function FennecLogo({
  variant = "color",
  showWordmark = false,
  showAiTag = false,
  size = 28,
  className = "",
}: FennecLogoProps) {
  const gradientId = `fennec-ember-${useId().replace(/:/g, "")}`;
  const monochromeFill = variant === "light" ? "#FFFFFF" : "#1A1423";
  const outerFill =
    variant === "color" ? `url(#${gradientId})` : monochromeFill;
  const innerFill = variant === "color" ? "#211138" : monochromeFill;
  const facetOpacity = variant === "color" ? 1 : 0.32;
  const markOnly = !showWordmark && !showAiTag;

  return (
    <span className={`inline-flex shrink-0 items-center gap-2.5 ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role={markOnly ? "img" : undefined}
        aria-label={markOnly ? "Fennec AI" : undefined}
        aria-hidden={markOnly ? undefined : true}
      >
        <defs>
          <linearGradient
            id={gradientId}
            x1="5"
            y1="3"
            x2="30"
            y2="33"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#FF5C1C" />
            <stop offset="1" stopColor="#FF8A4C" />
          </linearGradient>
        </defs>
        <path
          d="M3.5 2.5 17.2 9.8v7L9.5 23.8l-4.2-5.4L3.5 2.5Z"
          fill={outerFill}
        />
        <path
          d="M3.5 2.5 17.2 9.8v7L9.5 23.8l-4.2-5.4L3.5 2.5Z"
          transform="translate(36 0) scale(-1 1)"
          fill={outerFill}
        />
        <path
          d="m6.9 6.8 8.7 4.8.3 4.5-5.8 5.2-1.9-3.6L6.9 6.8Z"
          fill={innerFill}
          opacity={facetOpacity}
        />
        <path
          d="m6.9 6.8 8.7 4.8.3 4.5-5.8 5.2-1.9-3.6L6.9 6.8Z"
          transform="translate(36 0) scale(-1 1)"
          fill={innerFill}
          opacity={facetOpacity}
        />
        <path
          d="m9.3 20.2 7.95-3.7v14.3l-5.35-3.7-3.5-3.6 0.9-3.3Z"
          fill={outerFill}
        />
        <path
          d="m9.3 20.2 7.95-3.7v14.3l-5.35-3.7-3.5-3.6 0.9-3.3Z"
          transform="translate(36 0) scale(-1 1)"
          fill={outerFill}
        />
      </svg>
      {showWordmark || showAiTag ? (
        <span className="inline-flex items-baseline gap-1.5">
          {showWordmark ? (
            <span
              className="font-sans font-semibold leading-none tracking-[-0.03em]"
              style={{ fontSize: Math.max(14, size * 0.55) }}
            >
              Fennec
            </span>
          ) : null}
          {showAiTag ? (
            <span className="font-sans text-[11px] font-medium leading-none tracking-[0.04em] opacity-65">
              AI
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
