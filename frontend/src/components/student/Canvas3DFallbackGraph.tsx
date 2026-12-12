"use client";

import * as React from "react";
import type { GraphLink, GraphNode } from "@/types/skillproof";
import type {
  LabelMode,
  LegendFilter,
  StudioTheme,
} from "@/components/student/ForceGraph3DCanvas";

export interface StructuredNodeLayout {
  node: GraphNode;
  x: number;
  y: number;
  z: number;
  tier: 0 | 1 | 2;
  targetRadius: number;
  sectorAngle: number;
  baseRadius: number;
}

export interface Canvas3DFallbackGraphProps {
  nodes: GraphNode[];
  links: GraphLink[];
  legendFilter: LegendFilter;
  focusMode: boolean;
  labelMode?: LabelMode;
  selectedNodeId: string | null;
  onSelectNode: (node: GraphNode | null) => void;
  onHoverNode?: (node: GraphNode | null) => void;
  resetNonce: number;
  isExpanded: boolean;
  studioTheme?: StudioTheme;
  autoOrbit?: boolean;
}

interface ProjectedNode extends StructuredNodeLayout {
  rx: number;
  ry: number;
  rz: number;
  screenX: number;
  screenY: number;
  scale: number;
  drawRadius: number;
  focused: boolean;
}

interface FallbackPalette {
  background: string;
  tierCoreRing: string;
  tier1Ring: string;
  tier2Ring: string;
  floorAxis: string;
  tierCaption: string;
  candidate: string;
  candidateGlow: string;
  candidateRing: string;
  category: string;
  categoryEdge: string;
  verified: string;
  verifiedHighlight: string;
  verifiedHalo: string;
  unverified: string;
  unverifiedEdge: string;
  project: string;
  projectEdge: string;
  linkDefault: string;
  linkActive: string;
  linkDimmed: string;
  labelPrimary: string;
  labelBg: string;
  labelBorder: string;
  pulse: string;
}

const STUDIO_DARK_PALETTE: FallbackPalette = {
  background: "transparent",
  tierCoreRing: "rgba(255, 92, 28, 0.24)",
  tier1Ring: "rgba(139, 92, 246, 0.26)",
  tier2Ring: "rgba(16, 185, 129, 0.20)",
  floorAxis: "rgba(139, 92, 246, 0.12)",
  tierCaption: "rgba(196, 181, 253, 0.62)",
  candidate: "#FF5C1C",
  candidateGlow: "#FF9F70",
  candidateRing: "#FDBA74",
  category: "#64748B",
  categoryEdge: "#CBD5E1",
  verified: "#10B981",
  verifiedHighlight: "#A7F3D0",
  verifiedHalo: "#6EE7B7",
  unverified: "#F59E0B",
  unverifiedEdge: "#FBBF24",
  project: "#6D28D9",
  projectEdge: "#C4B5FD",
  linkDefault: "rgba(196, 181, 253, 0.24)",
  linkActive: "rgba(250, 248, 255, 0.92)",
  linkDimmed: "rgba(157, 145, 184, 0.08)",
  labelPrimary: "#FFFFFF",
  labelBg: "rgba(15, 10, 26, 0.88)",
  labelBorder: "rgba(167, 139, 250, 0.42)",
  pulse: "#34D399",
};

const STUDIO_LIGHT_PALETTE: FallbackPalette = {
  background: "transparent",
  tierCoreRing: "rgba(255, 92, 28, 0.24)",
  tier1Ring: "rgba(109, 40, 217, 0.22)",
  tier2Ring: "rgba(5, 150, 105, 0.18)",
  floorAxis: "rgba(109, 40, 217, 0.10)",
  tierCaption: "rgba(74, 67, 88, 0.68)",
  candidate: "#FF5C1C",
  candidateGlow: "#FED7AA",
  candidateRing: "#EA580C",
  category: "#64748B",
  categoryEdge: "#334155",
  verified: "#059669",
  verifiedHighlight: "#A7F3D0",
  verifiedHalo: "#10B981",
  unverified: "#D97706",
  unverifiedEdge: "#B45309",
  project: "#6D28D9",
  projectEdge: "#C4B5FD",
  linkDefault: "rgba(33, 17, 56, 0.19)",
  linkActive: "rgba(109, 40, 217, 0.88)",
  linkDimmed: "rgba(33, 17, 56, 0.07)",
  labelPrimary: "#1A1423",
  labelBg: "rgba(255, 255, 255, 0.94)",
  labelBorder: "rgba(109, 40, 217, 0.28)",
  pulse: "#059669",
};

const AMBIENT_DEPTH_DOTS: Array<{ x: number; y: number; z: number; size: number }> =
  (() => {
    const pts: Array<{ x: number; y: number; z: number; size: number }> = [];
    const total = 80;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < total; i += 1) {
      const yNorm = 1 - (i / (total - 1)) * 2;
      const rAtY = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
      const theta = goldenAngle * i * 1.43;
      const r = 240 + ((i * 47) % 180);
      pts.push({
        x: Math.cos(theta) * rAtY * r,
        y: yNorm * r * 0.84,
        z: Math.sin(theta) * rAtY * r,
        size: i % 3 === 0 ? 1.8 : 1.3,
      });
    }
    return pts;
  })();

function matchesLegendFilter(node: GraphNode, filter: LegendFilter): boolean {
  if (filter === "all") return true;
  if (filter === "verified_skill") {
    return node.group === "skill" && node.is_verified === true;
  }
  if (filter === "unverified_skill") {
    return node.group === "skill" && node.is_verified !== true;
  }
  return node.group === filter;
}

/**
 * Deterministic 3-tier concentric radial hierarchy:
 * - Tier 0 (r = 0): Candidate Root pinned at core
 * - Tier 1 (r = 68..80): Projects & Domain Categories spaced evenly on inner ring
 * - Tier 2 (r = 142..172): Verified Skills & Unverified Claims fanned near their parent sector
 */
export function buildStructured3DLayout(
  nodes: GraphNode[],
  links: GraphLink[]
): StructuredNodeLayout[] {
  const candidates: GraphNode[] = [];
  const tier1: GraphNode[] = [];
  const skills: GraphNode[] = [];

  for (const node of nodes) {
    if (node.group === "candidate") candidates.push(node);
    else if (node.group === "project" || node.group === "category")
      tier1.push(node);
    else skills.push(node);
  }

  // Sort Tier 1 so projects and categories interleave cleanly
  tier1.sort((a, b) => {
    if (a.group !== b.group) return a.group === "project" ? -1 : 1;
    return a.label.localeCompare(b.label);
  });

  const adjacency = new Map<string, string[]>();
  const nodeById = new Map<string, GraphNode>();
  for (const n of nodes) {
    nodeById.set(n.id, n);
    adjacency.set(n.id, []);
  }
  for (const l of links) {
    const src = String(l.source);
    const tgt = String(l.target);
    adjacency.get(src)?.push(tgt);
    adjacency.get(tgt)?.push(src);
  }

  const out: StructuredNodeLayout[] = [];

  // Tier 0: Candidate Core
  candidates.forEach((node, idx) => {
    const offset =
      candidates.length > 1 ? (idx - (candidates.length - 1) / 2) * 24 : 0;
    out.push({
      node,
      x: offset,
      y: 0,
      z: 0,
      tier: 0,
      targetRadius: 0,
      sectorAngle: 0,
      baseRadius: 15.5,
    });
  });

  // Tier 1: Inner Ring (Projects & Categories)
  const tier1Angles = new Map<string, number>();
  const tier1Count = Math.max(1, tier1.length);
  tier1.forEach((node, idx) => {
    const angle = (idx / tier1Count) * Math.PI * 2;
    const radius = node.group === "project" ? 78 : 68;
    const yWave =
      (idx % 2 === 0 ? 1 : -1) * 11 + Math.sin(angle * 2) * 7;
    tier1Angles.set(node.id, angle);
    out.push({
      node,
      x: Math.cos(angle) * radius,
      y: yWave,
      z: Math.sin(angle) * radius,
      tier: 1,
      targetRadius: radius,
      sectorAngle: angle,
      baseRadius: node.group === "project" ? 11 : 9.5,
    });
  });

  // Group Tier 2 skills by their parent Tier 1 node (preferring Project, then Category)
  const skillBuckets = new Map<string, GraphNode[]>();
  const orphanSkills: GraphNode[] = [];

  for (const skill of skills) {
    const neighborIds = adjacency.get(skill.id) ?? [];
    let parentId: string | null = null;

    for (const nid of neighborIds) {
      const candidateParent = nodeById.get(nid);
      if (candidateParent?.group === "project" && tier1Angles.has(nid)) {
        parentId = nid;
        break;
      }
    }
    if (!parentId) {
      for (const nid of neighborIds) {
        if (tier1Angles.has(nid)) {
          parentId = nid;
          break;
        }
      }
    }
    if (!parentId && skill.category) {
      const matchedCat = tier1.find(
        (t) =>
          t.group === "category" &&
          t.label.toLowerCase() === skill.category?.toLowerCase()
      );
      if (matchedCat) parentId = matchedCat.id;
    }

    if (parentId) {
      const bucket = skillBuckets.get(parentId) ?? [];
      bucket.push(skill);
      skillBuckets.set(parentId, bucket);
    } else {
      orphanSkills.push(skill);
    }
  }

  const placedSkills: Array<{
    node: GraphNode;
    desiredAngle: number;
    radius: number;
    y: number;
  }> = [];

  // Place bucketed skills cleanly in fanned arcs behind their parent Project/Category
  skillBuckets.forEach((bucket, parentId) => {
    const baseAngle = tier1Angles.get(parentId) ?? 0;
    bucket.sort((a, b) => Number(b.is_verified) - Number(a.is_verified));
    const total = bucket.length;
    const maxFan = Math.min(0.95, Math.max(0.22, total * 0.22));
    bucket.forEach((skill, idx) => {
      const frac = total === 1 ? 0 : idx / (total - 1) - 0.5;
      const desiredAngle = baseAngle + frac * maxFan;
      const radius = skill.is_verified
        ? 142 + (idx % 2) * 14
        : 164 + (idx % 2) * 14;
      const y = ((idx % 3) - 1) * 19;
      placedSkills.push({ node: skill, desiredAngle, radius, y });
    });
  });

  // Place any unbucketed skills evenly around outer perimeter
  orphanSkills.forEach((skill, idx) => {
    const angle =
      (idx / Math.max(1, orphanSkills.length)) * Math.PI * 2 + 0.35;
    const radius = skill.is_verified ? 148 : 168;
    const y = ((idx % 3) - 1) * 18;
    placedSkills.push({ node: skill, desiredAngle: angle, radius, y });
  });

  // Angular relaxation pass to ensure Tier 2 pills never pile onto the exact same azimuth
  placedSkills.sort((a, b) => a.desiredAngle - b.desiredAngle);
  const minSep = Math.min(0.28, (Math.PI * 2) / Math.max(8, placedSkills.length * 1.15));
  for (let pass = 0; pass < 3; pass += 1) {
    for (let i = 1; i < placedSkills.length; i += 1) {
      const prev = placedSkills[i - 1];
      const curr = placedSkills[i];
      if (curr.desiredAngle - prev.desiredAngle < minSep) {
        const push = (minSep - (curr.desiredAngle - prev.desiredAngle)) * 0.5;
        prev.desiredAngle -= push;
        curr.desiredAngle += push;
      }
    }
  }

  placedSkills.forEach(({ node, desiredAngle, radius, y }) => {
    const valBoost = typeof node.val === "number" ? Math.min(3.5, node.val * 0.32) : 0;
    out.push({
      node,
      x: Math.cos(desiredAngle) * radius,
      y,
      z: Math.sin(desiredAngle) * radius,
      tier: 2,
      targetRadius: radius,
      sectorAngle: desiredAngle,
      baseRadius: (node.is_verified ? 7.8 : 7.2) + valBoost,
    });
  });

  return out;
}

export function computeProvenanceChain(
  anchorId: string | null,
  nodeById: Map<string, GraphNode>,
  adjacency: Map<string, Set<string>>
): { chainNodes: Set<string>; chainEdges: Set<string> } {
  const chainNodes = new Set<string>();
  const chainEdges = new Set<string>();
  if (!anchorId) return { chainNodes, chainEdges };

  const edgeKey = (a: string, b: string) => (a < b ? `${a}::${b}` : `${b}::${a}`);
  const anchorNode = nodeById.get(anchorId);
  if (!anchorNode) return { chainNodes, chainEdges };

  chainNodes.add(anchorId);
  const directNeighbors = adjacency.get(anchorId) ?? new Set<string>();

  for (const nid of directNeighbors) {
    chainNodes.add(nid);
    chainEdges.add(edgeKey(anchorId, nid));

    // If hovering/selecting a skill, extend provenance chain from connected Project/Category -> Candidate Root
    if (anchorNode.group === "skill") {
      const midNode = nodeById.get(nid);
      if (midNode && (midNode.group === "project" || midNode.group === "category")) {
        const midNeighbors = adjacency.get(nid) ?? new Set<string>();
        for (const candId of midNeighbors) {
          const maybeCand = nodeById.get(candId);
          if (maybeCand?.group === "candidate") {
            chainNodes.add(candId);
            chainEdges.add(edgeKey(nid, candId));
          }
        }
      }
    }
  }

  return { chainNodes, chainEdges };
}

function getSemanticColor(node: GraphNode, palette: FallbackPalette): string {
  if (node.group === "candidate") return palette.candidate;
  if (node.group === "category") return palette.category;
  if (node.group === "project") return palette.project;
  return node.is_verified ? palette.verified : palette.unverified;
}

function projectPoint(
  px: number,
  py: number,
  pz: number,
  cosY: number,
  sinY: number,
  cosX: number,
  sinX: number,
  fov: number,
  baseCameraZ: number,
  cx: number,
  cy: number
) {
  const x1 = px * cosY - pz * sinY;
  const z1 = px * sinY + pz * cosY;
  const y2 = py * cosX - z1 * sinX;
  const z2 = py * sinX + z1 * cosX;
  const depth = baseCameraZ + z2;
  if (depth <= 35) return null;
  const scale = fov / depth;
  return {
    x1,
    y2,
    z2,
    scale,
    screenX: cx + x1 * scale,
    screenY: cy + y2 * scale,
  };
}

export function Canvas3DFallbackGraph({
  nodes,
  links,
  legendFilter,
  focusMode,
  labelMode = "smart",
  selectedNodeId,
  onSelectNode,
  onHoverNode,
  resetNonce,
  isExpanded,
  studioTheme = "dark",
  autoOrbit = true,
}: Canvas3DFallbackGraphProps) {
  const palette =
    studioTheme === "dark" ? STUDIO_DARK_PALETTE : STUDIO_LIGHT_PALETTE;

  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);

  const [hoveredNodeId, setHoveredNodeId] = React.useState<string | null>(null);
  const hoveredNodeIdRef = React.useRef<string | null>(null);

  const [dimensions, setDimensions] = React.useState<{
    width: number;
    height: number;
  }>({ width: 0, height: 0 });

  // Filter nodes & build safe links + adjacency + structured 3-tier layout
  const { positionedNodes, safeLinks, adjacency, nodeMap, rawNodeMap } =
    React.useMemo(() => {
      const filtered = nodes.filter((n) => matchesLegendFilter(n, legendFilter));
      const allowed = new Set(filtered.map((n) => n.id));
      const adj = new Map<string, Set<string>>();
      const rawMap = new Map<string, GraphNode>();

      for (const node of filtered) {
        adj.set(node.id, new Set());
        rawMap.set(node.id, node);
      }

      const prunedLinks: GraphLink[] = [];
      for (const link of links) {
        const src = String(link.source);
        const tgt = String(link.target);
        if (!allowed.has(src) || !allowed.has(tgt)) continue;
        prunedLinks.push({ ...link, source: src, target: tgt });
        adj.get(src)?.add(tgt);
        adj.get(tgt)?.add(src);
      }

      const layout = buildStructured3DLayout(filtered, prunedLinks);
      const map = new Map<string, StructuredNodeLayout>();
      for (const item of layout) {
        map.set(item.node.id, item);
      }

      return {
        positionedNodes: layout,
        safeLinks: prunedLinks,
        adjacency: adj,
        nodeMap: map,
        rawNodeMap: rawMap,
      };
    }, [nodes, links, legendFilter]);

  const camRef = React.useRef({
    rx: 0.36,
    ry: 0.42,
    zoom: 1.0,
    targetZoom: 1.0,
    centerX: 0,
    centerY: 0,
    centerZ: 0,
    targetCenterX: 0,
    targetCenterY: 0,
    targetCenterZ: 0,
    isDragging: false,
    dragDistance: 0,
    lastX: 0,
    lastY: 0,
    userPausedUntil: 0,
  });

  const projectedRef = React.useRef<ProjectedNode[]>([]);

  // Smoothly center on selectedNodeId
  React.useEffect(() => {
    if (!selectedNodeId) {
      camRef.current.targetCenterX = 0;
      camRef.current.targetCenterY = 0;
      camRef.current.targetCenterZ = 0;
      return;
    }
    const target = nodeMap.get(selectedNodeId);
    if (target) {
      camRef.current.targetCenterX = target.x;
      camRef.current.targetCenterY = target.y;
      camRef.current.targetCenterZ = target.z;
    }
  }, [selectedNodeId, nodeMap]);

  // Reset camera view when resetNonce bumps
  React.useEffect(() => {
    if (resetNonce === 0) return;
    camRef.current.rx = 0.36;
    camRef.current.ry = 0.42;
    camRef.current.targetZoom = 1.0;
    camRef.current.targetCenterX = 0;
    camRef.current.targetCenterY = 0;
    camRef.current.targetCenterZ = 0;
    camRef.current.userPausedUntil = 0;
  }, [resetNonce]);

  // Observe container dimensions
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
  }, [isExpanded]);

  // Non-passive wheel zoom listener
  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta = event.deltaY > 0 ? -0.1 : 0.1;
      camRef.current.targetZoom = Math.max(
        0.48,
        Math.min(2.6, camRef.current.targetZoom + delta)
      );
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  // Main 3D perspective projection + Canvas 2D render loop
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

    let rafId = 0;
    let lastTime = performance.now();
    let pulsePhase = 0;
    let gyroAngle = 0;
    let dustDrift = 0;

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      pulsePhase = (pulsePhase + dt * 0.65) % 1;
      gyroAngle += dt * 0.9;
      if (!reducedMotion) {
        dustDrift += dt * 0.015;
      }

      const cam = camRef.current;
      const hoverId = hoveredNodeIdRef.current;

      if (
        autoOrbit &&
        !cam.isDragging &&
        !hoverId &&
        !selectedNodeId &&
        now >= cam.userPausedUntil &&
        !reducedMotion
      ) {
        cam.ry += dt * 0.12;
      }

      const lerpAlpha = Math.min(1, dt * 8);
      cam.zoom += (cam.targetZoom - cam.zoom) * lerpAlpha;
      cam.centerX += (cam.targetCenterX - cam.centerX) * lerpAlpha;
      cam.centerY += (cam.targetCenterY - cam.centerY) * lerpAlpha;
      cam.centerZ += (cam.targetCenterZ - cam.centerZ) * lerpAlpha;

      const activeFocusId =
        focusMode && (hoverId ?? selectedNodeId)
          ? hoverId ?? selectedNodeId
          : null;
      const { chainNodes, chainEdges } = computeProvenanceChain(
        activeFocusId,
        rawNodeMap,
        adjacency
      );

      const labelAnchorId = hoverId ?? selectedNodeId;
      const { chainNodes: anchorChain } = computeProvenanceChain(
        labelAnchorId,
        rawNodeMap,
        adjacency
      );

      const width = dimensions.width;
      const height = dimensions.height;
      const cx = width / 2;
      const cy = height / 2;
      const cosY = Math.cos(cam.ry);
      const sinY = Math.sin(cam.ry);
      const cosX = Math.cos(cam.rx);
      const sinX = Math.sin(cam.rx);
      const fov = 560;
      const baseCameraZ = 520 / cam.zoom;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Far-Field 3D Ambient Depth Dots (80 points, r = 240..420)
      const cosDustY = Math.cos(cam.ry + dustDrift);
      const sinDustY = Math.sin(cam.ry + dustDrift);
      ctx.save();
      ctx.fillStyle =
        studioTheme === "dark"
          ? "rgba(196, 181, 253, 0.18)"
          : "rgba(124, 58, 237, 0.16)";
      for (const dot of AMBIENT_DEPTH_DOTS) {
        const dp = projectPoint(
          dot.x,
          dot.y,
          dot.z,
          cosDustY,
          sinDustY,
          cosX,
          sinX,
          fov,
          baseCameraZ,
          cx,
          cy
        );
        if (!dp) continue;
        const dr = Math.max(0.85, dot.size * dp.scale);
        ctx.beginPath();
        ctx.arc(dp.screenX, dp.screenY, dr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 3-Tier Concentric Guide Rings + Plinth Floor Glow on horizontal plane
      const planeY = 34;
      const plinthCenter = projectPoint(
        0 - cam.centerX,
        planeY - cam.centerY,
        0 - cam.centerZ,
        cosY,
        sinY,
        cosX,
        sinX,
        fov,
        baseCameraZ,
        cx,
        cy
      );
      if (plinthCenter) {
        const plinthRx = 180 * plinthCenter.scale;
        ctx.save();
        ctx.translate(plinthCenter.screenX, plinthCenter.screenY);
        ctx.scale(1, 0.42);
        const plinthGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, plinthRx);
        plinthGrad.addColorStop(
          0,
          studioTheme === "dark"
            ? "rgba(139, 92, 246, 0.14)"
            : "rgba(109, 40, 217, 0.10)"
        );
        plinthGrad.addColorStop(1, "rgba(109, 40, 217, 0)");
        ctx.fillStyle = plinthGrad;
        ctx.beginPath();
        ctx.arc(0, 0, plinthRx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      const tierRings = [
        { radius: 22, color: palette.tierCoreRing, caption: "" },
        {
          radius: 76,
          color: palette.tier1Ring,
          caption: "TIER 1 · PROJECTS & DOMAINS",
        },
        {
          radius: 158,
          color: palette.tier2Ring,
          caption: "TIER 2 · VERIFIED VS. CLAIMED SKILLS",
        },
      ];

      ctx.save();
      for (const ring of tierRings) {
        ctx.strokeStyle = ring.color;
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        let started = false;
        const segments = 68;
        for (let i = 0; i <= segments; i += 1) {
          const a = (i / segments) * Math.PI * 2;
          const pt = projectPoint(
            Math.cos(a) * ring.radius - cam.centerX,
            planeY - cam.centerY,
            Math.sin(a) * ring.radius - cam.centerZ,
            cosY,
            sinY,
            cosX,
            sinX,
            fov,
            baseCameraZ,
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

        if (ring.caption) {
          const labelPt = projectPoint(
            0 - cam.centerX,
            planeY - cam.centerY,
            ring.radius - cam.centerZ,
            cosY,
            sinY,
            cosX,
            sinX,
            fov,
            baseCameraZ,
            cx,
            cy
          );
          if (labelPt) {
            ctx.font = '600 9px "JetBrains Mono", monospace';
            const tw = ctx.measureText(ring.caption).width;
            ctx.fillStyle = palette.tierCaption;
            ctx.fillText(ring.caption, labelPt.screenX - tw / 2, labelPt.screenY + 11);
          }
        }
      }

      // Crosshair axes
      ctx.strokeStyle = palette.floorAxis;
      ctx.lineWidth = 1;
      for (const [ax1, az1, ax2, az2] of [
        [-190, 0, 190, 0],
        [0, -190, 0, 190],
      ]) {
        const p1 = projectPoint(
          ax1 - cam.centerX,
          planeY - cam.centerY,
          az1 - cam.centerZ,
          cosY,
          sinY,
          cosX,
          sinX,
          fov,
          baseCameraZ,
          cx,
          cy
        );
        const p2 = projectPoint(
          ax2 - cam.centerX,
          planeY - cam.centerY,
          az2 - cam.centerZ,
          cosY,
          sinY,
          cosX,
          sinX,
          fov,
          baseCameraZ,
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

      const projectedList: ProjectedNode[] = [];
      const projectedMap = new Map<string, ProjectedNode>();

      for (const item of positionedNodes) {
        const pt = projectPoint(
          item.x - cam.centerX,
          item.y - cam.centerY,
          item.z - cam.centerZ,
          cosY,
          sinY,
          cosX,
          sinX,
          fov,
          baseCameraZ,
          cx,
          cy
        );
        if (!pt) continue;

        const isSelected = item.node.id === selectedNodeId;
        const isHovered = item.node.id === hoverId;
        const focused = !activeFocusId || chainNodes.has(item.node.id);

        const drawRadius = Math.max(
          3.4,
          item.baseRadius *
            pt.scale *
            (isSelected ? 1.3 : isHovered ? 1.2 : 1.0)
        );

        const proj: ProjectedNode = {
          ...item,
          rx: pt.x1,
          ry: pt.y2,
          rz: pt.z2,
          screenX: pt.screenX,
          screenY: pt.screenY,
          scale: pt.scale,
          drawRadius,
          focused,
        };
        projectedList.push(proj);
        projectedMap.set(item.node.id, proj);
      }

      projectedList.sort((a, b) => b.rz - a.rz);
      projectedRef.current = projectedList;

      const edgeKey = (a: string, b: string) =>
        a < b ? `${a}::${b}` : `${b}::${a}`;

      // Curved quadratic edges + glowing proof particles on verified & spotlight edges
      for (const link of safeLinks) {
        const srcId = String(link.source);
        const tgtId = String(link.target);
        const src = projectedMap.get(srcId);
        const tgt = projectedMap.get(tgtId);
        if (!src || !tgt) continue;

        const linkFocused =
          activeFocusId !== null && chainEdges.has(edgeKey(srcId, tgtId));

        const dx = tgt.screenX - src.screenX;
        const dy = tgt.screenY - src.screenY;
        const mx = (src.screenX + tgt.screenX) / 2 - dy * 0.1;
        const my = (src.screenY + tgt.screenY) / 2 + dx * 0.1;

        ctx.beginPath();
        ctx.moveTo(src.screenX, src.screenY);
        ctx.quadraticCurveTo(mx, my, tgt.screenX, tgt.screenY);
        ctx.strokeStyle = !activeFocusId
          ? palette.linkDefault
          : linkFocused
          ? palette.linkActive
          : palette.linkDimmed;
        ctx.lineWidth = linkFocused ? 2.4 : !activeFocusId ? 1.1 : 0.6;
        ctx.stroke();

        const isVerifiedEdge =
          (src.node.group === "skill" && src.node.is_verified === true) ||
          (tgt.node.group === "skill" && tgt.node.is_verified === true);

        if ((isVerifiedEdge || linkFocused) && (!activeFocusId || linkFocused) && !reducedMotion) {
          const t = pulsePhase;
          const invT = 1 - t;
          const px =
            invT * invT * src.screenX +
            2 * invT * t * mx +
            t * t * tgt.screenX;
          const py =
            invT * invT * src.screenY +
            2 * invT * t * my +
            t * t * tgt.screenY;
          ctx.beginPath();
          ctx.arc(px, py, linkFocused ? 3.0 : 2.3, 0, Math.PI * 2);
          ctx.fillStyle = palette.pulse;
          ctx.fill();
        }
      }

      // Render nodes back-to-front with PBR silhouettes + crisp pill labels
      for (const p of projectedList) {
        const isSelected = p.node.id === selectedNodeId;
        const isHovered = p.node.id === hoverId;
        const r = p.drawRadius;

        ctx.save();
        if (!p.focused) {
          ctx.globalAlpha = 0.18;
        }

        if (isSelected || isHovered) {
          ctx.beginPath();
          ctx.arc(p.screenX, p.screenY, r + 6.5, 0, Math.PI * 2);
          ctx.strokeStyle = getSemanticColor(p.node, palette);
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }

        if (p.node.group === "candidate") {
          const grad = ctx.createRadialGradient(
            p.screenX - r * 0.3,
            p.screenY - r * 0.3,
            r * 0.12,
            p.screenX,
            p.screenY,
            r
          );
          grad.addColorStop(0, palette.candidateGlow);
          grad.addColorStop(0.55, palette.candidate);
          grad.addColorStop(1, "#9A3412");

          ctx.beginPath();
          ctx.arc(p.screenX, p.screenY, r, 0, Math.PI * 2);
          ctx.fillStyle = grad;
          ctx.fill();

          ctx.strokeStyle = palette.candidateRing;
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.ellipse(
            p.screenX,
            p.screenY,
            r * 1.56,
            r * 0.54,
            0.42 + (reducedMotion ? 0 : gyroAngle * 0.35),
            0,
            Math.PI * 2
          );
          ctx.stroke();

          ctx.beginPath();
          ctx.ellipse(
            p.screenX,
            p.screenY,
            r * 1.36,
            r * 0.46,
            -0.58 - (reducedMotion ? 0 : gyroAngle * 0.42),
            0,
            Math.PI * 2
          );
          ctx.stroke();
        } else if (p.node.group === "project") {
          const rx = r * 1.05;
          const ry = r * 1.24;
          const grad = ctx.createLinearGradient(
            p.screenX - rx,
            p.screenY - ry,
            p.screenX + rx,
            p.screenY + ry
          );
          grad.addColorStop(0, "#8B5CF6");
          grad.addColorStop(0.55, palette.project);
          grad.addColorStop(1, "#3B0764");

          ctx.beginPath();
          ctx.moveTo(p.screenX, p.screenY - ry);
          ctx.lineTo(p.screenX + rx, p.screenY);
          ctx.lineTo(p.screenX, p.screenY + ry);
          ctx.lineTo(p.screenX - rx, p.screenY);
          ctx.closePath();
          ctx.fillStyle = grad;
          ctx.fill();
          ctx.strokeStyle = palette.projectEdge;
          ctx.lineWidth = 1.25;
          ctx.stroke();
        } else if (p.node.group === "skill" && p.node.is_verified) {
          const grad = ctx.createRadialGradient(
            p.screenX - r * 0.32,
            p.screenY - r * 0.32,
            r * 0.1,
            p.screenX,
            p.screenY,
            r
          );
          grad.addColorStop(0, palette.verifiedHighlight);
          grad.addColorStop(0.45, palette.verified);
          grad.addColorStop(1, "#064E3B");

          ctx.beginPath();
          ctx.arc(p.screenX, p.screenY, r, 0, Math.PI * 2);
          ctx.fillStyle = grad;
          ctx.fill();

          ctx.beginPath();
          ctx.ellipse(
            p.screenX,
            p.screenY,
            r * 1.44,
            r * 0.44,
            0.35,
            0,
            Math.PI * 2
          );
          ctx.strokeStyle = palette.verifiedHalo;
          ctx.lineWidth = 1.3;
          ctx.stroke();
        } else if (p.node.group === "skill") {
          ctx.beginPath();
          ctx.arc(p.screenX, p.screenY, r, 0, Math.PI * 2);
          ctx.fillStyle = palette.unverified;
          ctx.save();
          ctx.globalAlpha = p.focused ? 0.28 : 0.08;
          ctx.fill();
          ctx.restore();

          ctx.save();
          ctx.setLineDash([3.5, 2.5]);
          ctx.beginPath();
          ctx.arc(p.screenX, p.screenY, r * 1.04, 0, Math.PI * 2);
          ctx.strokeStyle = palette.unverifiedEdge;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.beginPath();
          for (let side = 0; side < 6; side += 1) {
            const a = (side / 6) * Math.PI * 2 - Math.PI / 6;
            const hx = p.screenX + Math.cos(a) * r;
            const hy = p.screenY + Math.sin(a) * r * 0.86;
            if (side === 0) ctx.moveTo(hx, hy);
            else ctx.lineTo(hx, hy);
          }
          ctx.closePath();
          ctx.fillStyle = palette.category;
          ctx.fill();
          ctx.strokeStyle = palette.categoryEdge;
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }

        // High-contrast Pill Label respecting LabelMode ("smart" | "all" | "minimal")
        const inAnchorChain = anchorChain.has(p.node.id);
        let showLabel = false;
        if (p.focused) {
          if (labelMode === "all") {
            showLabel = true;
          } else if (labelMode === "minimal") {
            showLabel =
              p.node.group === "candidate" || isSelected || isHovered || inAnchorChain;
          } else {
            // "smart"
            showLabel =
              p.node.group === "candidate" ||
              p.node.group === "project" ||
              p.node.group === "category" ||
              (p.node.group === "skill" && p.node.is_verified === true) ||
              isSelected ||
              isHovered ||
              inAnchorChain;
          }
        }

        if (showLabel) {
          const label =
            p.node.label.length > 24
              ? `${p.node.label.slice(0, 22)}…`
              : p.node.label;
          ctx.font =
            isSelected || isHovered
              ? '700 11px "Plus Jakarta Sans", Inter, system-ui, sans-serif'
              : '600 10.5px "Plus Jakarta Sans", Inter, system-ui, sans-serif';
          const textWidth = ctx.measureText(label).width;
          const pillW = textWidth + 24;
          const pillH = 22;
          const px = p.screenX - pillW / 2;
          const py = p.screenY - r - pillH - 8;

          ctx.beginPath();
          ctx.roundRect(px, py, pillW, pillH, pillH / 2);
          ctx.fillStyle = palette.labelBg;
          ctx.fill();
          ctx.strokeStyle = palette.labelBorder;
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(px + 10, py + pillH / 2, 3, 0, Math.PI * 2);
          ctx.fillStyle = getSemanticColor(p.node, palette);
          ctx.fill();

          ctx.fillStyle = palette.labelPrimary;
          ctx.textBaseline = "middle";
          ctx.fillText(label, px + 17, py + pillH / 2 + 0.5);
        }

        ctx.restore();
      }

      rafId = window.requestAnimationFrame(drawFrame);
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    dimensions,
    positionedNodes,
    safeLinks,
    adjacency,
    rawNodeMap,
    focusMode,
    labelMode,
    selectedNodeId,
    palette,
    studioTheme,
    autoOrbit,
  ]);

  const pickNodeAt = React.useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    const list = projectedRef.current;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const p = list[i];
      const hitR = Math.max(13, p.drawRadius + 6);
      const dx = x - p.screenX;
      const dy = y - p.screenY;
      if (dx * dx + dy * dy <= hitR * hitR) {
        return p.node;
      }
    }
    return null;
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    camRef.current.isDragging = true;
    camRef.current.dragDistance = 0;
    camRef.current.lastX = e.clientX;
    camRef.current.lastY = e.clientY;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cam = camRef.current;
    if (cam.isDragging) {
      const dx = e.clientX - cam.lastX;
      const dy = e.clientY - cam.lastY;
      cam.dragDistance += Math.hypot(dx, dy);
      cam.lastX = e.clientX;
      cam.lastY = e.clientY;
      cam.ry += dx * 0.008;
      cam.rx = Math.max(-1.25, Math.min(1.25, cam.rx + dy * 0.008));
      return;
    }

    const hit = pickNodeAt(e.clientX, e.clientY);
    const nextId = hit ? hit.id : null;
    if (nextId !== hoveredNodeIdRef.current) {
      hoveredNodeIdRef.current = nextId;
      setHoveredNodeId(nextId);
      onHoverNode?.(hit);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const wasClick = camRef.current.dragDistance < 5;
    camRef.current.isDragging = false;
    if (!wasClick) {
      camRef.current.userPausedUntil = performance.now() + 2000;
    } else {
      const hit = pickNodeAt(e.clientX, e.clientY);
      onSelectNode(hit);
    }
  };

  const handlePointerLeave = () => {
    if (hoveredNodeIdRef.current !== null) {
      hoveredNodeIdRef.current = null;
      setHoveredNodeId(null);
      onHoverNode?.(null);
    }
  };

  return (
    <div
      ref={containerRef}
      className={`relative w-full overflow-hidden bg-transparent transition-[min-height] duration-200 ${
        isExpanded ? "h-screen" : "min-h-[540px] lg:min-h-[600px]"
      }`}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        aria-label="Interactive 3D projected skill graph canvas"
        className={`block w-full touch-none ${
          isExpanded ? "h-screen" : "h-[540px] lg:h-[600px]"
        } ${
          hoveredNodeId
            ? "cursor-pointer"
            : "cursor-grab active:cursor-grabbing"
        }`}
      />
    </div>
  );
}
