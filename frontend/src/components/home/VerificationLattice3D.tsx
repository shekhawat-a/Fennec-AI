"use client";

import * as React from "react";

type HubTone = "purple" | "orange" | "emerald";

interface HoloNode {
  id: number;
  x: number;
  y: number;
  z: number;
  baseRadius: number;
  isHub: boolean;
  tone: HubTone;
  tag?: string;
}

interface HoloArc {
  from: number;
  to: number;
  ctrlX: number;
  ctrlY: number;
  ctrlZ: number;
  isBridge: boolean;
}

interface CometPacket {
  arcIndex: number;
  progress: number;
  speed: number;
  tone: HubTone;
}

interface VerificationRipple {
  nodeId: number;
  age: number;
  duration: number;
  tone: HubTone;
}

interface HoloPalette {
  gridLine: string;
  orbitRing: string;
  orbitTick: string;
  arcDefault: string;
  arcBridge: string;
  purple: string;
  purpleGlow: string;
  orange: string;
  orangeGlow: string;
  emerald: string;
  emeraldGlow: string;
  tagBg: string;
  tagBorder: string;
  tagText: string;
}

const OBSIDIAN_PALETTE: HoloPalette = {
  gridLine: "rgba(139, 92, 246, 0.14)",
  orbitRing: "rgba(167, 139, 250, 0.36)",
  orbitTick: "rgba(221, 214, 254, 0.44)",
  arcDefault: "rgba(139, 92, 246, 0.38)",
  arcBridge: "rgba(139, 92, 246, 0.50)",
  purple: "#A78BFA",
  purpleGlow: "rgba(167, 139, 250, 0.52)",
  orange: "#FF7139",
  orangeGlow: "rgba(255, 92, 28, 0.55)",
  emerald: "#34D399",
  emeraldGlow: "rgba(52, 211, 153, 0.50)",
  tagBg: "rgba(15, 11, 22, 0.88)",
  tagBorder: "rgba(167, 139, 250, 0.35)",
  tagText: "#F8FAFC",
};

function buildFlankingTopology(): {
  nodes: HoloNode[];
  arcs: HoloArc[];
  hubCenters: Array<{ x: number; y: number; z: number; tone: HubTone }>;
} {
  const nodes: HoloNode[] = [];
  // Outward flank hubs targeting ~14-25% (left) and ~75-86% (right) of hero viewport
  const leftHub = { x: -465, y: -14, z: 24 };
  const rightHub = { x: 465, y: 14, z: -22 };

  const tags: Record<number, string> = {
    0: "FastAPI · Verified",
    2: "Commit #a8f2c",
    5: "PostgreSQL",
    8: "PyTorch · 94%",
    12: "Voice Audit",
    16: "GitHub Proof · 98%",
    18: "System Design",
    21: "Docker",
    26: "Trap Caught",
  };

  // Left Flank Hub + 15 Satellites (indices 0..15)
  nodes.push({
    id: 0,
    x: leftHub.x,
    y: leftHub.y,
    z: leftHub.z,
    baseRadius: 7.8,
    isHub: true,
    tone: "purple",
    tag: tags[0],
  });

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 1; i <= 15; i += 1) {
    const t = i / 15;
    const angle = goldenAngle * i * 1.4;
    const r = i % 3 === 0 ? 162 : 110;
    const x = leftHub.x + Math.cos(angle) * r * 1.08;
    const y = leftHub.y + (t - 0.5) * 285 + Math.sin(angle * 2) * 32;
    const z = leftHub.z + Math.sin(angle) * r * 0.95;
    const tone: HubTone =
      i % 3 === 0 ? "emerald" : i % 3 === 1 ? "purple" : "orange";
    nodes.push({
      id: i,
      x,
      y,
      z,
      baseRadius: tags[i] ? 5.6 : 3.9,
      isHub: Boolean(tags[i]),
      tone,
      tag: tags[i],
    });
  }

  // Right Flank Hub + 15 Satellites (indices 16..31)
  nodes.push({
    id: 16,
    x: rightHub.x,
    y: rightHub.y,
    z: rightHub.z,
    baseRadius: 7.8,
    isHub: true,
    tone: "emerald",
    tag: tags[16],
  });

  for (let i = 1; i <= 15; i += 1) {
    const idx = 16 + i;
    const t = i / 15;
    const angle = goldenAngle * i * 1.4 + 0.9;
    const r = i % 3 === 0 ? 162 : 110;
    const x = rightHub.x + Math.cos(angle) * r * 1.08;
    const y = rightHub.y + (t - 0.5) * 285 - Math.sin(angle * 2) * 32;
    const z = rightHub.z + Math.sin(angle) * r * 0.95;
    const tone: HubTone =
      i % 3 === 0 ? "orange" : i % 3 === 1 ? "emerald" : "purple";
    nodes.push({
      id: idx,
      x,
      y,
      z,
      baseRadius: tags[idx] ? 5.6 : 3.9,
      isHub: Boolean(tags[idx]),
      tone,
      tag: tags[idx],
    });
  }

  const arcs: HoloArc[] = [];
  const arcSet = new Set<string>();

  const addArc = (a: number, b: number, liftY: number, isBridge = false) => {
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (arcSet.has(key)) return;
    arcSet.add(key);
    const na = nodes[a];
    const nb = nodes[b];
    const midX = (na.x + nb.x) / 2;
    const midY = (na.y + nb.y) / 2 + liftY;
    const midZ = (na.z + nb.z) / 2 + (isBridge ? 48 : 22);
    arcs.push({
      from: a,
      to: b,
      ctrlX: midX,
      ctrlY: midY,
      ctrlZ: midZ,
      isBridge,
    });
  };

  for (const offset of [0, 16]) {
    for (let i = 0; i < 16; i += 1) {
      const a = offset + i;
      const distances = [];
      for (let j = 0; j < 16; j += 1) {
        if (i === j) continue;
        const b = offset + j;
        const d = Math.hypot(
          nodes[a].x - nodes[b].x,
          nodes[a].y - nodes[b].y,
          nodes[a].z - nodes[b].z
        );
        distances.push({ b, d });
      }
      distances.sort((p, q) => p.d - q.d);
      for (let k = 0; k < 2; k += 1) {
        const b = distances[k].b;
        const sign = (a + b) % 2 === 0 ? -24 : 24;
        addArc(a, b, sign, false);
      }
    }
  }

  // Sweeping top & bottom long-range curved data bridges framing center text cleanly
  addArc(0, 16, -275, true);
  addArc(2, 18, -245, true);
  addArc(5, 21, 255, true);
  addArc(12, 26, 275, true);
  addArc(8, 22, -230, true);

  return {
    nodes,
    arcs,
    hubCenters: [
      { ...leftHub, tone: "purple" },
      { ...rightHub, tone: "emerald" },
    ],
  };
}

function getToneColors(tone: HubTone, palette: HoloPalette) {
  if (tone === "emerald") {
    return { main: palette.emerald, glow: palette.emeraldGlow };
  }
  if (tone === "orange") {
    return { main: palette.orange, glow: palette.orangeGlow };
  }
  return { main: palette.purple, glow: palette.purpleGlow };
}

function project3D(
  x: number,
  y: number,
  z: number,
  cosY: number,
  sinY: number,
  cosX: number,
  sinX: number,
  fov: number,
  cameraZ: number,
  cx: number,
  cy: number
) {
  const x1 = x * cosY - z * sinY;
  const z1 = x * sinY + z * cosY;
  const y2 = y * cosX - z1 * sinX;
  const z2 = y * sinX + z1 * cosX;
  const depth = cameraZ + z2;
  if (depth <= 60) return null;
  const scale = fov / depth;
  return {
    screenX: cx + x1 * scale,
    screenY: cy + y2 * scale,
    scale,
    rz: z2,
  };
}

/**
 * Computes smooth elliptical safe-zone attenuation around the center hero copy
 * (x: 32%-68%, y: 22%-76%). Returns 0 inside the copy core and 1 on the flanks.
 */
function computeSafeZoneFactor(
  screenX: number,
  screenY: number,
  width: number,
  height: number
): number {
  if (width <= 0 || height <= 0) return 1;
  const nx = screenX / width;
  const ny = screenY / height;
  const dx = (nx - 0.5) / 0.19;
  const dy = (ny - 0.48) / 0.28;
  const dist = Math.hypot(dx, dy);
  const t = Math.max(0, Math.min(1, (dist - 0.72) / 0.45));
  return t * t * (3 - 2 * t);
}

export interface VerificationLattice3DProps {
  paused?: boolean;
}

export function VerificationLattice3D({
  paused = false,
}: VerificationLattice3DProps) {
  const palette = OBSIDIAN_PALETTE;

  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const topology = React.useMemo(() => buildFlankingTopology(), []);

  const [dimensions, setDimensions] = React.useState<{
    width: number;
    height: number;
  }>({ width: 0, height: 0 });

  const pausedRef = React.useRef(paused);
  React.useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.max(0, Math.floor(rect.width));
      const height = Math.max(0, Math.floor(rect.height));
      setDimensions((prev) =>
        prev.width === width && prev.height === height ? prev : { width, height }
      );
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || dimensions.width === 0 || dimensions.height === 0) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(dimensions.width * dpr);
    canvas.height = Math.floor(dimensions.height * dpr);

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    const tones: HubTone[] = ["purple", "orange", "emerald"];
    const bridgeIndices = topology.arcs
      .map((a, i) => (a.isBridge ? i : -1))
      .filter((i) => i >= 0);

    const comets: CometPacket[] = Array.from({ length: 12 }, (_, idx) => {
      const isBridgeSlot = idx < 4 && bridgeIndices.length > 0;
      const arcIndex = isBridgeSlot
        ? bridgeIndices[idx % bridgeIndices.length]
        : (idx * 7) % topology.arcs.length;
      return {
        arcIndex,
        progress: (idx * 0.11) % 1,
        speed: isBridgeSlot ? 0.3 + (idx % 3) * 0.05 : 0.46 + (idx % 4) * 0.07,
        tone: tones[idx % tones.length],
      };
    });

    const ripples: VerificationRipple[] = [];

    let targetMouseX = 0;
    let targetMouseY = 0;
    let camYaw = 0;
    let camPitch = 0.06;
    let driftTime = 0;
    let ringPhase = 0;

    const onPointerMove = (e: PointerEvent) => {
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      targetMouseX = (e.clientX / vw - 0.5) * 2;
      targetMouseY = (e.clientY / vh - 0.5) * 2;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });

    let rafId = 0;
    let lastTime = performance.now();

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const shouldAnimate = !pausedRef.current && !reducedMotion;

      if (shouldAnimate) {
        driftTime += dt;
        ringPhase += dt * 0.42;

        for (const comet of comets) {
          comet.progress += dt * comet.speed;
          if (comet.progress >= 1) {
            const finishedArc = topology.arcs[comet.arcIndex];
            ripples.push({
              nodeId: finishedArc.to,
              age: 0,
              duration: 1.15,
              tone: comet.tone,
            });
            if (ripples.length > 20) ripples.shift();

            const nextCandidates = topology.arcs
              .map((arc, idx) => ({ arc, idx }))
              .filter(({ arc }) => arc.from === finishedArc.to);
            if (nextCandidates.length > 0) {
              const pick =
                nextCandidates[
                  Math.floor((driftTime * 10 + comet.arcIndex) % nextCandidates.length)
                ];
              comet.arcIndex = pick.idx;
            } else {
              comet.arcIndex = (comet.arcIndex + 5) % topology.arcs.length;
            }
            comet.progress = 0;
          }
        }

        for (let i = ripples.length - 1; i >= 0; i -= 1) {
          ripples[i].age += dt;
          if (ripples[i].age >= ripples[i].duration) {
            ripples.splice(i, 1);
          }
        }
      }

      const swayYaw = shouldAnimate ? Math.sin(driftTime * 0.32) * 0.08 : 0;
      const swayPitch = shouldAnimate ? Math.cos(driftTime * 0.24) * 0.04 : 0;
      const desiredYaw = targetMouseX * 0.13 + swayYaw;
      const desiredPitch = 0.06 + targetMouseY * 0.075 + swayPitch;

      camYaw += (desiredYaw - camYaw) * 0.055;
      camPitch += (desiredPitch - camPitch) * 0.055;

      const width = dimensions.width;
      const height = dimensions.height;
      const cx = width / 2;
      const cy = height / 2;
      const cosY = Math.cos(camYaw);
      const sinY = Math.sin(camYaw);
      const cosX = Math.cos(camPitch);
      const sinX = Math.sin(camPitch);
      const responsiveScale = Math.max(0.56, Math.min(1.18, width / 1400));
      const fov = 780 * responsiveScale;
      const cameraZ = 820;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Layer A: Perspective Coordinate Floor Grid
      ctx.save();
      ctx.strokeStyle = palette.gridLine;
      ctx.lineWidth = 1.05;
      const gridY = 205;
      for (let gx = -700; gx <= 700; gx += 140) {
        const p1 = project3D(
          gx,
          gridY,
          -340,
          cosY,
          sinY,
          cosX,
          sinX,
          fov,
          cameraZ,
          cx,
          cy
        );
        const p2 = project3D(
          gx,
          gridY,
          340,
          cosY,
          sinY,
          cosX,
          sinX,
          fov,
          cameraZ,
          cx,
          cy
        );
        if (p1 && p2) {
          ctx.beginPath();
          ctx.moveTo(p1.screenX, p1.screenY);
          ctx.lineTo(p2.screenX, p2.screenY);
          ctx.stroke();
        }
      }
      for (let gz = -280; gz <= 280; gz += 112) {
        const p1 = project3D(
          -740,
          gridY,
          gz,
          cosY,
          sinY,
          cosX,
          sinX,
          fov,
          cameraZ,
          cx,
          cy
        );
        const p2 = project3D(
          740,
          gridY,
          gz,
          cosY,
          sinY,
          cosX,
          sinX,
          fov,
          cameraZ,
          cx,
          cy
        );
        if (p1 && p2) {
          ctx.beginPath();
          ctx.moveTo(p1.screenX, p1.screenY);
          ctx.lineTo(p2.screenX, p2.screenY);
          ctx.stroke();
        }
      }
      ctx.restore();

      // Layer B: Calibrated 3D Orbital Rings + Rotating Degree Tick Marks
      ctx.save();
      topology.hubCenters.forEach((hub, hIdx) => {
        const tilt = hIdx === 0 ? 0.36 : -0.34;
        const rotOffset = (hIdx === 0 ? 1 : -1) * ringPhase;

        for (const [rIdx, radius] of [104, 162].entries()) {
          ctx.strokeStyle =
            rIdx === 0
              ? "rgba(167, 139, 250, 0.44)"
              : "rgba(167, 139, 250, 0.28)";
          ctx.lineWidth = rIdx === 0 ? 1.55 : 1.15;
          ctx.beginPath();
          let started = false;
          const segs = 68;
          for (let i = 0; i <= segs; i += 1) {
            const a =
              (i / segs) * Math.PI * 2 + rotOffset * (rIdx === 0 ? 1 : -0.6);
            const lx = Math.cos(a) * radius;
            const lzRaw = Math.sin(a) * radius;
            const ly = lzRaw * Math.sin(tilt);
            const lz = lzRaw * Math.cos(tilt);
            const pt = project3D(
              hub.x + lx,
              hub.y + ly,
              hub.z + lz,
              cosY,
              sinY,
              cosX,
              sinX,
              fov,
              cameraZ,
              cx,
              cy
            );
            if (!pt) continue;
            if (!started) {
              ctx.moveTo(pt.screenX, pt.screenY);
              started = true;
            } else {
              ctx.lineTo(pt.screenX, pt.screenY);
            }
          }
          ctx.stroke();

          if (rIdx === 1) {
            ctx.strokeStyle = palette.orbitTick;
            ctx.lineWidth = 1.25;
            const ticks = 24;
            for (let t = 0; t < ticks; t += 1) {
              const a = (t / ticks) * Math.PI * 2 - rotOffset * 0.6;
              const innerR = t % 4 === 0 ? radius - 11 : radius - 6;
              const outerR = radius + 3;
              const cosA = Math.cos(a);
              const sinA = Math.sin(a);
              const pIn = project3D(
                hub.x + cosA * innerR,
                hub.y + sinA * innerR * Math.sin(tilt),
                hub.z + sinA * innerR * Math.cos(tilt),
                cosY,
                sinY,
                cosX,
                sinX,
                fov,
                cameraZ,
                cx,
                cy
              );
              const pOut = project3D(
                hub.x + cosA * outerR,
                hub.y + sinA * outerR * Math.sin(tilt),
                hub.z + sinA * outerR * Math.cos(tilt),
                cosY,
                sinY,
                cosX,
                sinX,
                fov,
                cameraZ,
                cx,
                cy
              );
              if (pIn && pOut) {
                ctx.beginPath();
                ctx.moveTo(pIn.screenX, pIn.screenY);
                ctx.lineTo(pOut.screenX, pOut.screenY);
                ctx.stroke();
              }
            }
          }
        }
      });
      ctx.restore();

      // Project all 3D nodes
      const projectedMap = new Map<
        number,
        {
          node: HoloNode;
          screenX: number;
          screenY: number;
          scale: number;
          rz: number;
          safeFactor: number;
        }
      >();
      const projectedList: Array<{
        node: HoloNode;
        screenX: number;
        screenY: number;
        scale: number;
        rz: number;
        safeFactor: number;
      }> = [];

      for (const node of topology.nodes) {
        const pt = project3D(
          node.x,
          node.y,
          node.z,
          cosY,
          sinY,
          cosX,
          sinX,
          fov,
          cameraZ,
          cx,
          cy
        );
        if (!pt) continue;
        const safeFactor = computeSafeZoneFactor(
          pt.screenX,
          pt.screenY,
          width,
          height
        );
        const entry = { node, ...pt, safeFactor };
        projectedMap.set(node.id, entry);
        projectedList.push(entry);
      }

      // Layer C: Crisp High-Contrast Curved 3D Data Arcs (1.3px - 2.0px)
      const projectedArcs: Array<{
        arc: HoloArc;
        sx: number;
        sy: number;
        mx: number;
        my: number;
        tx: number;
        ty: number;
      }> = [];

      for (const arc of topology.arcs) {
        const pFrom = projectedMap.get(arc.from);
        const pTo = projectedMap.get(arc.to);
        const pCtrl = project3D(
          arc.ctrlX,
          arc.ctrlY,
          arc.ctrlZ,
          cosY,
          sinY,
          cosX,
          sinX,
          fov,
          cameraZ,
          cx,
          cy
        );
        if (!pFrom || !pTo || !pCtrl) continue;

        const avgScale = (pFrom.scale + pTo.scale) * 0.5;
        ctx.save();
        ctx.strokeStyle = arc.isBridge ? palette.arcBridge : palette.arcDefault;
        ctx.globalAlpha = Math.max(0.5, Math.min(1, avgScale * 1.05));
        ctx.lineWidth = arc.isBridge ? 1.95 : 1.45;
        ctx.beginPath();
        ctx.moveTo(pFrom.screenX, pFrom.screenY);
        ctx.quadraticCurveTo(
          pCtrl.screenX,
          pCtrl.screenY,
          pTo.screenX,
          pTo.screenY
        );
        ctx.stroke();
        ctx.restore();

        projectedArcs.push({
          arc,
          sx: pFrom.screenX,
          sy: pFrom.screenY,
          mx: pCtrl.screenX,
          my: pCtrl.screenY,
          tx: pTo.screenX,
          ty: pTo.screenY,
        });
      }

      // Layer D: Glowing Comet Packets (12-step luminous tail + bloom head)
      for (const comet of comets) {
        const pa = projectedArcs[comet.arcIndex];
        if (!pa) continue;
        const toneColors = getToneColors(comet.tone, palette);

        for (let step = 11; step >= 0; step -= 1) {
          const sampleT = Math.max(0, comet.progress - step * 0.012);
          const inv = 1 - sampleT;
          const x =
            inv * inv * pa.sx + 2 * inv * sampleT * pa.mx + sampleT * sampleT * pa.tx;
          const y =
            inv * inv * pa.sy + 2 * inv * sampleT * pa.my + sampleT * sampleT * pa.ty;
          const safeMult =
            0.3 + 0.7 * computeSafeZoneFactor(x, y, width, height);
          const alpha = (step === 0 ? 1.0 : ((12 - step) / 12) * 0.72) * safeMult;
          const radius = step === 0 ? 4.3 : Math.max(1.0, 3.6 - step * 0.24);

          ctx.save();
          ctx.globalAlpha = alpha;
          if (step === 0) {
            const headAura = ctx.createRadialGradient(
              x,
              y,
              0.5,
              x,
              y,
              radius * 3.1
            );
            headAura.addColorStop(0, toneColors.glow);
            headAura.addColorStop(1, "rgba(0,0,0,0)");
            ctx.beginPath();
            ctx.arc(x, y, radius * 3.1, 0, Math.PI * 2);
            ctx.fillStyle = headAura;
            ctx.fill();
          }
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fillStyle = toneColors.main;
          ctx.fill();
          ctx.restore();
        }
      }

      // Layer E: Bold Expanding Arrival Verification Ripples (alpha 0.55 -> 0)
      for (const ripple of ripples) {
        const host = projectedMap.get(ripple.nodeId);
        if (!host) continue;
        const pct = ripple.age / ripple.duration;
        const toneColors = getToneColors(ripple.tone, palette);
        const radius =
          host.node.baseRadius * host.scale * (1.25 + pct * 3.4);

        ctx.save();
        ctx.globalAlpha =
          (1 - pct) * 0.55 * (0.25 + 0.75 * host.safeFactor);
        ctx.strokeStyle = toneColors.main;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(host.screenX, host.screenY, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Layer F: High-Saturation 3D Nodes & Pill-Style Micro-Telemetry Tags (back-to-front)
      projectedList.sort((a, b) => b.rz - a.rz);

      for (const item of projectedList) {
        const { node, screenX, screenY, scale, safeFactor } = item;
        const r = Math.max(2.6, node.baseRadius * scale);
        const baseDepthAlpha = Math.max(0.55, Math.min(1, scale * 1.05));
        const nodeAlpha = baseDepthAlpha * (0.22 + 0.78 * safeFactor);
        const toneColors = getToneColors(node.tone, palette);

        ctx.save();
        ctx.globalAlpha = nodeAlpha;

        // Soft luminous outer aura halo
        const auraR = r * (node.isHub ? 3.3 : 2.5);
        const auraGrad = ctx.createRadialGradient(
          screenX,
          screenY,
          r * 0.25,
          screenX,
          screenY,
          auraR
        );
        auraGrad.addColorStop(0, toneColors.glow);
        auraGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.beginPath();
        ctx.arc(screenX, screenY, auraR, 0, Math.PI * 2);
        ctx.fillStyle = auraGrad;
        ctx.fill();

        // Crisp outer structural halo ring on hubs
        if (node.isHub) {
          ctx.beginPath();
          ctx.arc(screenX, screenY, r * 1.56, 0, Math.PI * 2);
          ctx.strokeStyle = toneColors.main;
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }

        // High-saturation core sphere
        ctx.beginPath();
        ctx.arc(screenX, screenY, r, 0, Math.PI * 2);
        ctx.fillStyle = toneColors.main;
        ctx.fill();

        // Dark-glass micro-telemetry pill (fades to 0 inside center copy safe-zone)
        const tagAlpha = baseDepthAlpha * safeFactor;
        if (node.tag && scale > 0.65 && tagAlpha > 0.04) {
          const tagScale = Math.max(0.82, Math.min(1.06, scale * 0.96));
          const fontPx = Math.round(10.5 * tagScale * 10) / 10;
          ctx.font = `600 ${fontPx}px "JetBrains Mono", ui-monospace, SFMono-Regular, monospace`;
          const textW = ctx.measureText(node.tag).width;
          const pillW = textW + 24;
          const pillH = Math.round(22 * tagScale);
          const px = screenX - pillW / 2;
          const py = screenY - r - pillH - 7;

          ctx.globalAlpha = tagAlpha;
          ctx.beginPath();
          ctx.roundRect(px, py, pillW, pillH, 6);
          ctx.fillStyle = palette.tagBg;
          ctx.fill();
          ctx.strokeStyle = palette.tagBorder;
          ctx.lineWidth = 1;
          ctx.stroke();

          // Glowing status dot
          ctx.beginPath();
          ctx.arc(px + 9.5, py + pillH / 2, 5.2, 0, Math.PI * 2);
          ctx.fillStyle = toneColors.glow;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(px + 9.5, py + pillH / 2, 2.7, 0, Math.PI * 2);
          ctx.fillStyle = toneColors.main;
          ctx.fill();

          ctx.fillStyle = palette.tagText;
          ctx.textBaseline = "middle";
          ctx.fillText(node.tag, px + 17, py + pillH / 2 + 0.5);
        }

        ctx.restore();
      }

      rafId = window.requestAnimationFrame(drawFrame);
    };

    rafId = window.requestAnimationFrame(drawFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
    };
  }, [dimensions, topology, palette]);

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      <canvas
        ref={canvasRef}
        aria-label="Holographic 3D SkillProof verification lattice background"
        className="block h-full w-full"
      />
    </div>
  );
}
