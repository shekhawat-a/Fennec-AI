"use client";

import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";

export type IsometricSeriesTone = "emerald" | "purple" | "orange" | "slate";

interface ToneFaces {
  top: string;
  left: string;
  right: string;
  leftBottom: string;
  rightBottom: string;
}

const SERIES_TONES: Record<IsometricSeriesTone, ToneFaces> = {
  emerald: {
    top: "#6EE7B7",
    left: "#10B981",
    leftBottom: "#059669",
    right: "#047857",
    rightBottom: "#065F46",
  },
  purple: {
    top: "#C4B5FD",
    left: "#8B5CF6",
    leftBottom: "#6D28D9",
    right: "#5B21B6",
    rightBottom: "#4C1D95",
  },
  orange: {
    top: "#FDBA74",
    left: "#FF5C1C",
    leftBottom: "#EA580C",
    right: "#C2410C",
    rightBottom: "#9A3412",
  },
  slate: {
    top: "#94A3B8",
    left: "#475569",
    leftBottom: "#334155",
    right: "#1E293B",
    rightBottom: "#0F172A",
  },
};

export interface IsometricBarDatum {
  value: number; // 0..100
  callout: string;
  sublabel?: string;
}

export interface IsometricSeries {
  id: string;
  label: string;
  tone: IsometricSeriesTone;
  values: IsometricBarDatum[];
}

export interface IsometricBarChart3DProps {
  categories: string[];
  series: IsometricSeries[];
  defaultFeatured?: {
    seriesId: string;
    categoryIndex: number;
  };
  reducedMotion?: boolean;
  ariaLabel?: string;
}

interface Pt {
  x: number;
  y: number;
}

const VIEW_W = 560;
const VIEW_H = 380;
const COS_ISO = 0.866;
const SIN_ISO = 0.46;
const MAX_H = 140;

function toPoints(pts: Pt[]): string {
  return pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
}

export function IsometricBarChart3D({
  categories,
  series,
  defaultFeatured,
  reducedMotion = false,
  ariaLabel = "3D Isometric Telemetry Chart",
}: IsometricBarChart3DProps) {
  const instanceId = React.useId().replace(/:/g, "");

  // Order series back-to-front (last series drawn is front-most)
  // Expect caller to pass front-most series first in legend order, OR reverse for back-to-front draw
  const seriesCount = Math.max(1, series.length);
  const categoryCount = Math.max(1, categories.length);

  // Back-to-front: index 0 in `series` is primary (front-most), last index in `series` is back-most
  const depthOrderedSeries = React.useMemo(
    () =>
      series.map((s, legendIdx) => ({
        series: s,
        legendIdx,
        depthIdx: seriesCount - 1 - legendIdx,
      })),
    [series, seriesCount]
  );

  const initialActiveKey = React.useMemo(() => {
    if (defaultFeatured) {
      return `${defaultFeatured.seriesId}::${defaultFeatured.categoryIndex}`;
    }
    const firstSeries = series[0];
    return firstSeries ? `${firstSeries.id}::0` : "";
  }, [defaultFeatured, series]);

  const [activeKey, setActiveKey] = React.useState<string>(initialActiveKey);

  // Geometry constants in (u, v, y) space
  // u runs back-left -> front-bottom (categories left-to-right along front-left axis)
  // v runs back-right -> front-bottom (series back-to-front along front-right axis)
  const uStep = 56;
  const vStep = seriesCount <= 2 ? 64 : 46;
  const barU = 26;
  const barV = seriesCount <= 2 ? 28 : 22;

  const totalU = categoryCount * uStep;
  const totalV = seriesCount * vStep;

  // Center the stage cleanly inside the 560x380 viewBox
  const originX = 280 - ((totalU - totalV) * COS_ISO) / 2;
  const originY = 188;

  const project = React.useCallback(
    (u: number, v: number, y: number): Pt => ({
      x: originX + (u - v) * COS_ISO,
      y: originY + (u + v) * SIN_ISO - y,
    }),
    [originX, originY]
  );

  // Compute all prism render descriptors back-to-front: depthIdx ascending, then categoryIdx ascending
  const prisms = React.useMemo(() => {
    const items: Array<{
      key: string;
      category: string;
      seriesId: string;
      seriesLabel: string;
      tone: IsometricSeriesTone;
      datum: IsometricBarDatum;
      depthIdx: number;
      categoryIdx: number;
      height: number;
      tBack: Pt;
      tRight: Pt;
      tFront: Pt;
      tLeft: Pt;
      bRight: Pt;
      bFront: Pt;
      bLeft: Pt;
      anchorX: number;
      anchorY: number;
    }> = [];

    const sortedDepth = [...depthOrderedSeries].sort(
      (a, b) => a.depthIdx - b.depthIdx
    );

    for (const { series: ser, depthIdx } of sortedDepth) {
      for (let cIdx = 0; cIdx < categoryCount; cIdx++) {
        const datum = ser.values[cIdx] ?? { value: 0, callout: "0%" };
        const clampedVal = Math.max(0, Math.min(100, datum.value));
        const height = Math.max(4, (clampedVal / 100) * MAX_H);

        const uCenter = (cIdx + 0.5) * uStep;
        const vCenter = (depthIdx + 0.5) * vStep;
        const u0 = uCenter - barU / 2;
        const u1 = uCenter + barU / 2;
        const v0 = vCenter - barV / 2;
        const v1 = vCenter + barV / 2;

        const tBack = project(u0, v0, height);
        const tRight = project(u1, v0, height);
        const tFront = project(u1, v1, height);
        const tLeft = project(u0, v1, height);
        const bRight = project(u1, v0, 0);
        const bFront = project(u1, v1, 0);
        const bLeft = project(u0, v1, 0);

        const topCenter = project(uCenter, vCenter, height);

        items.push({
          key: `${ser.id}::${cIdx}`,
          category: categories[cIdx] ?? "",
          seriesId: ser.id,
          seriesLabel: ser.label,
          tone: ser.tone,
          datum,
          depthIdx,
          categoryIdx: cIdx,
          height,
          tBack,
          tRight,
          tFront,
          tLeft,
          bRight,
          bFront,
          bLeft,
          anchorX: topCenter.x,
          anchorY: topCenter.y,
        });
      }
    }
    return items;
  }, [
    barU,
    barV,
    categories,
    categoryCount,
    depthOrderedSeries,
    project,
    uStep,
    vStep,
  ]);

  const activePrism =
    prisms.find((p) => p.key === activeKey) ?? prisms[prisms.length - 1] ?? null;

  // Isometric stage grid vertices
  const floorCorners = [
    project(0, 0, 0),
    project(totalU, 0, 0),
    project(totalU, totalV, 0),
    project(0, totalV, 0),
  ];
  const backLeftWall = [
    project(0, totalV, 0),
    project(0, 0, 0),
    project(0, 0, MAX_H),
    project(0, totalV, MAX_H),
  ];
  const backRightWall = [
    project(0, 0, 0),
    project(totalU, 0, 0),
    project(totalU, 0, MAX_H),
    project(0, 0, MAX_H),
  ];

  // XYZ gizmo in top-right corner
  const gizmoOrigin = { x: 510, y: 52 };
  const gizmoLen = 20;
  const gizmoX = {
    x: gizmoOrigin.x + gizmoLen * COS_ISO,
    y: gizmoOrigin.y + gizmoLen * SIN_ISO,
  };
  const gizmoZ = {
    x: gizmoOrigin.x - gizmoLen * COS_ISO,
    y: gizmoOrigin.y + gizmoLen * SIN_ISO,
  };
  const gizmoY = { x: gizmoOrigin.x, y: gizmoOrigin.y - gizmoLen };

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
      {/* Main Isometric SVG Stage + Floating Callout Pill */}
      <div className="relative flex-1 overflow-visible rounded-xl border border-[#261E38] bg-[#06040A] p-2 sm:p-3">
        <div className="relative w-full" style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}` }}>
          <svg
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            className="h-full w-full overflow-visible select-none"
            role="img"
            aria-label={ariaLabel}
          >
            <defs>
              {(Object.keys(SERIES_TONES) as IsometricSeriesTone[]).map(
                (toneKey) => {
                  const t = SERIES_TONES[toneKey];
                  return (
                    <React.Fragment key={toneKey}>
                      <linearGradient
                        id={`iso-left-${instanceId}-${toneKey}`}
                        x1="0%"
                        y1="0%"
                        x2="0%"
                        y2="100%"
                      >
                        <stop offset="0%" stopColor={t.left} />
                        <stop offset="100%" stopColor={t.leftBottom} />
                      </linearGradient>
                      <linearGradient
                        id={`iso-right-${instanceId}-${toneKey}`}
                        x1="0%"
                        y1="0%"
                        x2="0%"
                        y2="100%"
                      >
                        <stop offset="0%" stopColor={t.right} />
                        <stop offset="100%" stopColor={t.rightBottom} />
                      </linearGradient>
                    </React.Fragment>
                  );
                }
              )}

              <filter
                id={`iso-glow-${instanceId}`}
                x="-30%"
                y="-30%"
                width="160%"
                height="160%"
              >
                <feDropShadow
                  dx="0"
                  dy="0"
                  stdDeviation="4"
                  floodColor="#FFFFFF"
                  floodOpacity="0.32"
                />
              </filter>

              {prisms.map((p) => {
                const clipId = `clip-${instanceId}-${p.seriesId}-${p.categoryIdx}`;
                return (
                  <clipPath key={clipId} id={clipId}>
                    <polygon
                      points={toPoints([
                        p.tBack,
                        p.tRight,
                        p.bRight,
                        p.bFront,
                        p.bLeft,
                        p.tLeft,
                      ])}
                    />
                  </clipPath>
                );
              })}
            </defs>

            {/* Isometric Floor & Back Walls */}
            <polygon
              points={toPoints(backLeftWall)}
              fill="rgba(255,255,255,0.015)"
              stroke="rgba(255,255,255,0.07)"
              strokeWidth="1"
            />
            <polygon
              points={toPoints(backRightWall)}
              fill="rgba(255,255,255,0.02)"
              stroke="rgba(255,255,255,0.07)"
              strokeWidth="1"
            />
            <polygon
              points={toPoints(floorCorners)}
              fill="rgba(255,255,255,0.025)"
              stroke="rgba(255,255,255,0.09)"
              strokeWidth="1"
            />

            {/* Y-Axis Horizontal Wireframe Lines & Scale Ticks (0%, 50%, 100%) */}
            {[0, 50, 100].map((pct) => {
              const yVal = (pct / 100) * MAX_H;
              const pFrontLeft = project(0, totalV, yVal);
              const pCorner = project(0, 0, yVal);
              const pFrontRight = project(totalU, 0, yVal);
              return (
                <g key={pct}>
                  <polyline
                    points={toPoints([pFrontLeft, pCorner, pFrontRight])}
                    fill="none"
                    stroke="rgba(255,255,255,0.07)"
                    strokeWidth="1"
                    strokeDasharray={pct === 0 ? undefined : "3 3"}
                  />
                  <text
                    x={pFrontLeft.x - 8}
                    y={pFrontLeft.y + 3}
                    textAnchor="end"
                    className="fill-[#9D91B8] font-mono text-[9.5px]"
                  >
                    {pct}%
                  </text>
                </g>
              );
            })}

            {/* Floor Grid Lines: Category & Series Subdivisions */}
            {Array.from({ length: categoryCount + 1 }).map((_, i) => {
              const u = i * uStep;
              const a = project(u, 0, 0);
              const b = project(u, totalV, 0);
              return (
                <line
                  key={`u-grid-${i}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="rgba(255,255,255,0.06)"
                  strokeWidth="1"
                />
              );
            })}
            {Array.from({ length: seriesCount + 1 }).map((_, i) => {
              const v = i * vStep;
              const a = project(0, v, 0);
              const b = project(totalU, v, 0);
              return (
                <line
                  key={`v-grid-${i}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="rgba(255,255,255,0.06)"
                  strokeWidth="1"
                />
              );
            })}

            {/* XYZ Axis Gizmo (Top-Right) */}
            <g aria-hidden="true" opacity={0.85}>
              <line
                x1={gizmoOrigin.x}
                y1={gizmoOrigin.y}
                x2={gizmoY.x}
                y2={gizmoY.y}
                stroke="#C4B5FD"
                strokeWidth="1.2"
              />
              <text
                x={gizmoY.x}
                y={gizmoY.y - 5}
                textAnchor="middle"
                className="fill-[#C4B5FD] font-mono text-[8.5px] font-semibold"
              >
                Y
              </text>
              <line
                x1={gizmoOrigin.x}
                y1={gizmoOrigin.y}
                x2={gizmoX.x}
                y2={gizmoX.y}
                stroke="#6EE7B7"
                strokeWidth="1.2"
              />
              <text
                x={gizmoX.x + 7}
                y={gizmoX.y + 4}
                textAnchor="start"
                className="fill-[#6EE7B7] font-mono text-[8.5px] font-semibold"
              >
                X
              </text>
              <line
                x1={gizmoOrigin.x}
                y1={gizmoOrigin.y}
                x2={gizmoZ.x}
                y2={gizmoZ.y}
                stroke="#FDBA74"
                strokeWidth="1.2"
              />
              <text
                x={gizmoZ.x - 7}
                y={gizmoZ.y + 4}
                textAnchor="end"
                className="fill-[#FDBA74] font-mono text-[8.5px] font-semibold"
              >
                Z
              </text>
              <circle cx={gizmoOrigin.x} cy={gizmoOrigin.y} r="1.8" fill="#FFFFFF" />
            </g>

            {/* 3D Isometric Prisms (Painter's Order Back-to-Front) */}
            {prisms.map((p) => {
              const tone = SERIES_TONES[p.tone];
              const isActive = activePrism?.key === p.key;
              const clipId = `clip-${instanceId}-${p.seriesId}-${p.categoryIdx}`;
              const delay = reducedMotion
                ? 0
                : (p.depthIdx + p.categoryIdx) * 0.065;

              return (
                <g
                  key={p.key}
                  clipPath={`url(#${clipId})`}
                  tabIndex={0}
                  role="button"
                  aria-label={`${p.category} ${p.seriesLabel}: ${p.datum.callout}`}
                  onMouseEnter={() => setActiveKey(p.key)}
                  onFocus={() => setActiveKey(p.key)}
                  onClick={() => setActiveKey(p.key)}
                  className="cursor-pointer outline-none"
                  filter={isActive ? `url(#iso-glow-${instanceId})` : undefined}
                >
                  <motion.g
                    initial={reducedMotion ? { y: 0 } : { y: p.height }}
                    animate={{ y: 0 }}
                    transition={{
                      duration: reducedMotion ? 0 : 0.65,
                      delay,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                  >
                    {/* Left Lit Face */}
                    <polygon
                      points={toPoints([p.tLeft, p.tFront, p.bFront, p.bLeft])}
                      fill={`url(#iso-left-${instanceId}-${p.tone})`}
                      stroke={
                        isActive
                          ? "rgba(255,255,255,0.75)"
                          : "rgba(255,255,255,0.12)"
                      }
                      strokeWidth={isActive ? 1.2 : 0.6}
                    />
                    {/* Right Shaded Face */}
                    <polygon
                      points={toPoints([p.tFront, p.tRight, p.bRight, p.bFront])}
                      fill={`url(#iso-right-${instanceId}-${p.tone})`}
                      stroke={
                        isActive
                          ? "rgba(255,255,255,0.75)"
                          : "rgba(255,255,255,0.12)"
                      }
                      strokeWidth={isActive ? 1.2 : 0.6}
                    />
                    {/* Top Diamond Face */}
                    <polygon
                      points={toPoints([p.tBack, p.tRight, p.tFront, p.tLeft])}
                      fill={tone.top}
                      stroke={
                        isActive
                          ? "rgba(255,255,255,0.9)"
                          : "rgba(255,255,255,0.22)"
                      }
                      strokeWidth={isActive ? 1.3 : 0.7}
                    />
                  </motion.g>
                </g>
              );
            })}

            {/* Category Labels along Front-Left Axis (v = totalV) */}
            {categories.map((cat, idx) => {
              const pt = project((idx + 0.5) * uStep, totalV + 12, 0);
              return (
                <text
                  key={cat}
                  x={pt.x}
                  y={pt.y + 4}
                  textAnchor="end"
                  className="fill-[#E9E2F8] font-mono text-[10px] font-semibold"
                >
                  {cat}
                </text>
              );
            })}

            {/* Series Labels along Front-Right Axis (u = totalU) */}
            {depthOrderedSeries.map(({ series: ser, depthIdx }) => {
              const pt = project(totalU + 12, (depthIdx + 0.5) * vStep, 0);
              return (
                <text
                  key={ser.id}
                  x={pt.x}
                  y={pt.y + 4}
                  textAnchor="start"
                  className="fill-[#9D91B8] font-mono text-[9.5px] font-medium"
                >
                  {ser.label}
                </text>
              );
            })}
          </svg>

          {/* Crisp Floating Callout Pill Directly Above Active Bar */}
          <AnimatePresence mode="wait">
            {activePrism ? (
              <motion.div
                key={activePrism.key}
                initial={
                  reducedMotion ? { opacity: 1 } : { opacity: 0, y: 4, scale: 0.96 }
                }
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -2 }}
                transition={{ duration: reducedMotion ? 0 : 0.16, ease: "easeOut" }}
                style={{
                  left: `${(activePrism.anchorX / VIEW_W) * 100}%`,
                  top: `${Math.max(12, (activePrism.anchorY / VIEW_H) * 100 - 3.5)}%`,
                }}
                className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md bg-white px-2.5 py-1 font-mono text-xs font-bold text-[#1A1423] shadow-lg"
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className="inline-block h-2 w-2 rounded-xs"
                    style={{ backgroundColor: SERIES_TONES[activePrism.tone].left }}
                  />
                  <span>{activePrism.datum.callout}</span>
                </div>
                {activePrism.datum.sublabel ? (
                  <div className="mt-0.5 text-[9.5px] font-semibold text-[#5E5475]">
                    {activePrism.datum.sublabel}
                  </div>
                ) : null}
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </div>

      {/* Compact Right-Side Isometric Legend */}
      <div className="flex flex-row flex-wrap gap-2 lg:w-40 lg:flex-col lg:gap-2.5">
        {series.map((ser) => {
          const tone = SERIES_TONES[ser.tone];
          const isSeriesHighlighted = activePrism?.seriesId === ser.id;
          return (
            <button
              key={ser.id}
              type="button"
              onClick={() => setActiveKey(`${ser.id}::0`)}
              className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors ${
                isSeriesHighlighted
                  ? "border-white/25 bg-white/[0.06] text-white"
                  : "border-[#261E38] bg-[#06040A] text-[#C8C0D8] hover:border-white/20 hover:text-white"
              }`}
            >
              {/* Mini 3D Isometric Cube Swatch */}
              <svg
                viewBox="0 0 18 18"
                className="h-4 w-4 shrink-0"
                aria-hidden="true"
              >
                <polygon points="9,2 16,5.8 9,9.6 2,5.8" fill={tone.top} />
                <polygon points="2,5.8 9,9.6 9,16.5 2,12.7" fill={tone.left} />
                <polygon points="9,9.6 16,5.8 16,12.7 9,16.5" fill={tone.right} />
              </svg>
              <span className="font-mono text-[10.5px] font-semibold leading-tight">
                {ser.label}
              </span>
            </button>
          );
        })}
        <p className="hidden pt-1 font-mono text-[9.5px] leading-relaxed text-[#7E7498] lg:block">
          Hover or tap any 3D prism to inspect telemetry.
        </p>
      </div>
    </div>
  );
}
