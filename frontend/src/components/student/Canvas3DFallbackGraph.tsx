"use client";

import * as React from "react";
import { useReducedMotion } from "framer-motion";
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
  candidate: string;
  candidateGlow: string;
  candidateRing: string;
  category: string;
  categoryEdge: string;
  verified: string;
  verifiedHighlight: string;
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
  candidate: "#FF5C1C",
  candidateGlow: "#FF9F70",
  candidateRing: "#FDBA74",
  category: "#A78BFA",
  categoryEdge: "#C4B5FD",
  verified: "#10B981",
  verifiedHighlight: "#A7F3D0",
  unverified: "#F59E0B",
  unverifiedEdge: "#FBBF24",
  project: "#6D28D9",
  projectEdge: "#C4B5FD",
  linkDefault: "rgba(196, 181, 253, 0.18)",
  linkActive: "rgba(250, 248, 255, 0.92)",
  linkDimmed: "rgba(157, 145, 184, 0.08)",
  labelPrimary: "#FFFFFF",
  labelBg: "rgba(11, 7, 20, 0.82)",
  labelBorder: "rgba(255, 255, 255, 0.12)",
  pulse: "#34D399",
};

const STUDIO_LIGHT_PALETTE: FallbackPalette = {
  background: "transparent",
  candidate: "#FF5C1C",
  candidateGlow: "#FED7AA",
  candidateRing: "#EA580C",
  category: "#818CF8",
  categoryEdge: "#4338CA",
  verified: "#059669",
  verifiedHighlight: "#A7F3D0",
  unverified: "#D97706",
  unverifiedEdge: "#B45309",
  project: "#6D28D9",
  projectEdge: "#C4B5FD",
  linkDefault: "rgba(33, 17, 56, 0.18)",
  linkActive: "rgba(109, 40, 217, 0.88)",
  linkDimmed: "rgba(33, 17, 56, 0.07)",
  labelPrimary: "#1A1423",
  labelBg: "rgba(255, 255, 255, 0.88)",
  labelBorder: "rgba(109, 40, 217, 0.16)",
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
      const r = 220 + ((i * 47) % 150);
      pts.push({
        x: Math.cos(theta) * rAtY * r,
        y: yNorm * r,
        z: Math.sin(theta) * rAtY * r,
        size: i % 3 === 0 ? 1.5 : 1.1,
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

const GOLDEN_ANGLE = Math.PI * (1 + Math.sqrt(5));
const NEBULA_RADIUS = 180;
const MIN_NODE_DISTANCE = 25;

function fibonacciDirection(index: number, count: number) {
  const phi = Math.acos(1 - (2 * (index + 0.5)) / Math.max(1, count));
  const theta = GOLDEN_ANGLE * index;
  return {
    x: Math.sin(phi) * Math.cos(theta),
    y: Math.cos(phi),
    z: Math.sin(phi) * Math.sin(theta),
  };
}

function normalizePoint(point: { x: number; y: number; z: number }, radius: number) {
  const length = Math.hypot(point.x, point.y, point.z) || 1;
  return {
    x: (point.x / length) * radius,
    y: (point.y / length) * radius,
    z: (point.z / length) * radius,
  };
}

/** Deterministic 3-shell spherical topology with a bounded 3D repulsion pass. */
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

  // Keep the hub sequence stable so repeated renders retain the same topology.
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

  // Shell 0: Candidate core
  candidates.forEach((node) => {
    out.push({
      node,
      x: 0,
      y: 0,
      z: 0,
      tier: 0,
      targetRadius: 0,
      sectorAngle: 0,
      baseRadius: 12,
    });
  });

  // Shell 1: Projects and categories spread over all three axes.
  const hubDirections = new Map<string, { x: number; y: number; z: number }>();
  const hubRadius = NEBULA_RADIUS * 0.46;
  tier1.forEach((node, idx) => {
    const direction = fibonacciDirection(idx, tier1.length);
    hubDirections.set(node.id, direction);
    const position = normalizePoint(direction, hubRadius);
    out.push({
      node,
      ...position,
      tier: 1,
      targetRadius: hubRadius,
      sectorAngle: Math.atan2(direction.z, direction.x),
      baseRadius: node.group === "project" ? 7.4 : 6.6,
    });
  });

  // Group skills by parent hub, preferring a project then category.
  const skillBuckets = new Map<string, GraphNode[]>();
  const orphanSkills: GraphNode[] = [];

  for (const skill of skills) {
    const neighborIds = adjacency.get(skill.id) ?? [];
    let parentId: string | null = null;

    for (const nid of neighborIds) {
      const candidateParent = nodeById.get(nid);
      if (candidateParent?.group === "project" && hubDirections.has(nid)) {
        parentId = nid;
        break;
      }
    }
    if (!parentId) {
      for (const nid of neighborIds) {
        if (hubDirections.has(nid)) {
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
    position: { x: number; y: number; z: number };
    radius: number;
  }> = [];
  let skillIndex = 0;

  skillBuckets.forEach((bucket, parentId) => {
    const base = hubDirections.get(parentId) ?? { x: 0, y: 1, z: 0 };
    const reference = Math.abs(base.y) > 0.88
      ? { x: 1, y: 0, z: 0 }
      : { x: 0, y: 1, z: 0 };
    const tangent = normalizePoint(
      {
        x: base.y * reference.z - base.z * reference.y,
        y: base.z * reference.x - base.x * reference.z,
        z: base.x * reference.y - base.y * reference.x,
      },
      1
    );
    const bitangent = {
      x: base.y * tangent.z - base.z * tangent.y,
      y: base.z * tangent.x - base.x * tangent.z,
      z: base.x * tangent.y - base.y * tangent.x,
    };
    bucket.sort((a, b) => Number(b.is_verified) - Number(a.is_verified));
    bucket.forEach((skill, idx) => {
      const spread = Math.min(0.88, 0.34 + bucket.length * 0.025);
      const theta = GOLDEN_ANGLE * (skillIndex + idx * 0.37);
      const cosAngle = 1 - spread * ((idx + 0.5) / bucket.length);
      const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));
      const direction = {
        x: base.x * cosAngle + sinAngle * (tangent.x * Math.cos(theta) + bitangent.x * Math.sin(theta)),
        y: base.y * cosAngle + sinAngle * (tangent.y * Math.cos(theta) + bitangent.y * Math.sin(theta)),
        z: base.z * cosAngle + sinAngle * (tangent.z * Math.cos(theta) + bitangent.z * Math.sin(theta)),
      };
      const radius = skill.is_verified
        ? NEBULA_RADIUS * (0.88 + (idx % 3) * 0.012)
        : NEBULA_RADIUS * (1.02 + (idx % 4) * 0.02);
      placedSkills.push({
        node: skill,
        position: normalizePoint(direction, radius),
        radius,
      });
      skillIndex += 1;
    });
  });

  orphanSkills.forEach((skill, idx) => {
    const direction = fibonacciDirection(idx + tier1.length, orphanSkills.length + tier1.length);
    const radius = skill.is_verified
      ? NEBULA_RADIUS * 0.9
      : NEBULA_RADIUS * 1.04;
    placedSkills.push({
      node: skill,
      position: normalizePoint(direction, radius),
      radius,
    });
  });

  // Repel shell nodes in 3D, then constrain each to its assigned spherical shell.
  const hubLayouts = out.filter((item) => item.tier === 1);
  const allSpherical = [
    ...hubLayouts.map((item) => ({
      position: { x: item.x, y: item.y, z: item.z },
      radius: item.targetRadius,
    })),
    ...placedSkills,
  ];
  for (let iteration = 0; iteration < 28; iteration += 1) {
    for (let i = 0; i < allSpherical.length; i += 1) {
      const a = allSpherical[i];
      for (let j = i + 1; j < allSpherical.length; j += 1) {
        const b = allSpherical[j];
        const dx = b.position.x - a.position.x;
        const dy = b.position.y - a.position.y;
        const dz = b.position.z - a.position.z;
        const distance = Math.hypot(dx, dy, dz);
        if (distance >= MIN_NODE_DISTANCE) continue;
        const angle = GOLDEN_ANGLE * (i + j + iteration + 1);
        const ux = distance > 0.001 ? dx / distance : Math.cos(angle);
        const uy = distance > 0.001 ? dy / distance : Math.sin(angle) * 0.5;
        const uz = distance > 0.001 ? dz / distance : Math.sin(angle + 1.7);
        const push = (MIN_NODE_DISTANCE - distance) * 0.32;
        a.position.x -= ux * push;
        a.position.y -= uy * push;
        a.position.z -= uz * push;
        b.position.x += ux * push;
        b.position.y += uy * push;
        b.position.z += uz * push;
      }
    }
    for (const item of allSpherical) {
      item.position = normalizePoint(item.position, item.radius);
    }
  }

  hubLayouts.forEach((item, idx) => {
    Object.assign(item, allSpherical[idx].position);
  });

  placedSkills.forEach(({ node }, idx) => {
    const placed = allSpherical[tier1.length + idx];
    const valBoost = typeof node.val === "number" ? Math.min(1.5, node.val * 0.16) : 0;
    out.push({
      node,
      ...placed.position,
      tier: 2,
      targetRadius: placed.radius,
      sectorAngle: Math.atan2(placed.position.z, placed.position.x),
      baseRadius: (node.is_verified ? 5.5 : 5.1) + valBoost,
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
  const reducedMotion = Boolean(useReducedMotion());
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

    let rafId = 0;
    let lastTime = performance.now();
    let pulsePhase = 0;
    let gyroAngle = 0;
    let dustDrift = 0;
    let orbitBaseRx: number | null = null;

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      pulsePhase = (pulsePhase + dt * 0.65) % 1;
      if (!reducedMotion) {
        dustDrift += dt * 0.015;
      }

      const cam = camRef.current;
      const hoverId = hoveredNodeIdRef.current;

      const shouldAnimateOrbit =
        autoOrbit &&
        !cam.isDragging &&
        !hoverId &&
        !selectedNodeId &&
        now >= cam.userPausedUntil &&
        !reducedMotion;
      if (shouldAnimateOrbit) {
        gyroAngle += dt * 0.9;
        cam.ry += dt * 0.12;
        if (orbitBaseRx === null) orbitBaseRx = cam.rx;
        cam.rx = orbitBaseRx + Math.sin(now * 0.00016) * 0.035;
      } else {
        orbitBaseRx = cam.rx;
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
      const fov = 500;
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

      // Three faint, tilted spherical orbital arcs replace the flat floor rings.
      ctx.save();
      ctx.strokeStyle =
        studioTheme === "dark"
          ? "rgba(167, 139, 250, 0.10)"
          : "rgba(109, 40, 217, 0.09)";
      ctx.lineWidth = 1;
      const arcRadius = 192;
      for (let ring = 0; ring < 3; ring += 1) {
        ctx.beginPath();
        let started = false;
        for (let i = 0; i <= 88; i += 1) {
          const angle = (i / 88) * Math.PI * 2;
          const c = Math.cos(angle) * arcRadius;
          const s = Math.sin(angle) * arcRadius;
          const point =
            ring === 0
              ? { x: c, y: s, z: 0 }
              : ring === 1
                ? { x: c, y: 0, z: s }
                : { x: c * 0.72, y: s, z: c * 0.69 };
          const projected = projectPoint(
            point.x - cam.centerX,
            point.y - cam.centerY,
            point.z - cam.centerZ,
            cosY,
            sinY,
            cosX,
            sinX,
            fov,
            baseCameraZ,
            cx,
            cy
          );
          if (!projected) continue;
          if (!started) {
            ctx.moveTo(projected.screenX, projected.screenY);
            started = true;
          } else {
            ctx.lineTo(projected.screenX, projected.screenY);
          }
        }
        ctx.stroke();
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

      projectedList.sort((a, b) => a.rz - b.rz);
      projectedRef.current = projectedList;

      const edgeKey = (a: string, b: string) =>
        a < b ? `${a}::${b}` : `${b}::${a}`;

      const visibleLabelIds = new Set<string>();
      const labelOpacityById = new Map<string, number>();
      const labelCandidates: Array<{
        node: ProjectedNode;
        priority: number;
        opacity: number;
        rect: { left: number; right: number; top: number; bottom: number };
      }> = [];
      for (const projected of projectedList) {
        const id = projected.node.id;
        const selectedOrHovered = id === selectedNodeId || id === hoverId;
        const isNeighbor = anchorChain.has(id) && !selectedOrHovered;
        const isCandidate = projected.node.group === "candidate";
        const isHub =
          projected.node.group === "project" ||
          projected.node.group === "category";
        const isVerified =
          projected.node.group === "skill" &&
          projected.node.is_verified === true;
        const included =
          labelMode === "all" ||
          selectedOrHovered ||
          isNeighbor ||
          isCandidate ||
          (labelMode === "smart" && (isHub || isVerified));
        if (!included || !projected.focused) continue;

        const priority = selectedOrHovered
          ? 0
          : isNeighbor
            ? 1
            : isCandidate
              ? 2
              : isHub
                ? 3
                : 4;
        const radius3d =
          Math.hypot(projected.rx, projected.ry, projected.rz) || 1;
        const frontness = projected.rz / radius3d;
        if (labelMode === "smart" && frontness < 0 && priority > 1) continue;

        const label =
          projected.node.label.length > 24
            ? `${projected.node.label.slice(0, 22)}…`
            : projected.node.label;
        ctx.font = `${priority === 0 ? 600 : 500} ${
          labelMode === "all" ? "9.5px" : "11.5px"
        } Inter, system-ui, sans-serif`;
        const pillWidth = ctx.measureText(label).width + 22;
        const pillHeight = labelMode === "all" ? 17 : 20;
        const x = projected.screenX;
        const y = projected.screenY - projected.drawRadius - pillHeight - 7;
        const rect = {
          left: x - pillWidth / 2 - 5,
          right: x + pillWidth / 2 + 5,
          top: y - 5,
          bottom: y + pillHeight + 5,
        };
        if (
          rect.right < 0 ||
          rect.left > width ||
          rect.bottom < 0 ||
          rect.top > height
        ) {
          continue;
        }
        labelCandidates.push({
          node: projected,
          priority,
          opacity:
            frontness < 0
              ? 0.28 + Math.min(0.22, Math.abs(frontness) * 0.22)
              : 1,
          rect,
        });
      }

      labelCandidates.sort(
        (a, b) => a.priority - b.priority || b.node.rz - a.node.rz
      );
      const occupiedLabels: Array<{
        left: number;
        right: number;
        top: number;
        bottom: number;
      }> = [];
      const labelLimit =
        labelMode === "all" ? projectedList.length : activeFocusId ? 48 : 12;
      for (const labelCandidate of labelCandidates) {
        if (
          labelCandidate.priority > 1 &&
          visibleLabelIds.size >= labelLimit
        ) {
          continue;
        }
        const overlaps = occupiedLabels.some(
          (rect) =>
            rect.left < labelCandidate.rect.right &&
            rect.right > labelCandidate.rect.left &&
            rect.top < labelCandidate.rect.bottom &&
            rect.bottom > labelCandidate.rect.top
        );
        if (overlaps) continue;
        visibleLabelIds.add(labelCandidate.node.node.id);
        labelOpacityById.set(
          labelCandidate.node.node.id,
          labelCandidate.opacity
        );
        occupiedLabels.push(labelCandidate.rect);
      }

      // Curved quadratic edges + glowing proof particles on verified & spotlight edges
      for (const link of safeLinks) {
        const srcId = String(link.source);
        const tgtId = String(link.target);
        const src = projectedMap.get(srcId);
        const tgt = projectedMap.get(tgtId);
        if (!src || !tgt) continue;

        const linkFocused =
          activeFocusId !== null && chainEdges.has(edgeKey(srcId, tgtId));
        const midX = (src.rx + tgt.rx) * 0.5;
        const midY = (src.ry + tgt.ry) * 0.5;
        const midZ = (src.rz + tgt.rz) * 0.5;
        const linkFrontness =
          midZ / (Math.hypot(midX, midY, midZ) || 1);
        const depthOpacity =
          linkFrontness < 0 ? 0.28 + 0.22 * (linkFrontness + 1) : 1;

        const dx = tgt.screenX - src.screenX;
        const dy = tgt.screenY - src.screenY;
        const mx = (src.screenX + tgt.screenX) / 2 - dy * 0.1;
        const my = (src.screenY + tgt.screenY) / 2 + dx * 0.1;

        ctx.save();
        ctx.globalAlpha =
          depthOpacity *
          (activeFocusId ? (linkFocused ? 0.85 : 0.15) : 1);
        ctx.beginPath();
        ctx.moveTo(src.screenX, src.screenY);
        ctx.quadraticCurveTo(mx, my, tgt.screenX, tgt.screenY);
        ctx.strokeStyle = !activeFocusId
          ? palette.linkDefault
          : linkFocused
          ? palette.linkActive
          : palette.linkDimmed;
        ctx.lineWidth = linkFocused ? 1.8 : !activeFocusId ? 0.72 : 0.4;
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
        ctx.restore();
      }

      // Render nodes back-to-front with PBR silhouettes + crisp pill labels
      for (const p of projectedList) {
        const isSelected = p.node.id === selectedNodeId;
        const isHovered = p.node.id === hoverId;
        const r = p.drawRadius;

        ctx.save();
        const frontness = p.rz / (Math.hypot(p.rx, p.ry, p.rz) || 1);
        const depthOpacity =
          frontness < 0 ? 0.28 + 0.22 * (frontness + 1) : 1;
        ctx.globalAlpha = (p.focused ? 1 : 0.15) * depthOpacity;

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
          ctx.lineWidth = 1.05;
          ctx.beginPath();
          ctx.ellipse(
            p.screenX,
            p.screenY,
            r * 1.28,
            r * 0.48,
            0.42 + (reducedMotion ? 0 : gyroAngle * 0.35),
            0,
            Math.PI * 2
          );
          ctx.stroke();

          ctx.beginPath();
          ctx.ellipse(
            p.screenX,
            p.screenY,
            r * 1.12,
            r * 0.38,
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

        } else if (p.node.group === "skill") {
          ctx.beginPath();
          ctx.arc(p.screenX, p.screenY, r, 0, Math.PI * 2);
          ctx.fillStyle = palette.unverified;
          ctx.save();
          ctx.globalAlpha = (p.focused ? 0.28 : 0.08) * depthOpacity;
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

        if (visibleLabelIds.has(p.node.id)) {
          const label =
            p.node.label.length > 24
              ? `${p.node.label.slice(0, 22)}…`
              : p.node.label;
          ctx.save();
          ctx.globalAlpha = labelOpacityById.get(p.node.id) ?? 1;
          ctx.font = `${isSelected || isHovered ? 600 : 500} ${
            labelMode === "all" ? "9.5px" : "11.5px"
          } Inter, system-ui, sans-serif`;
          const textWidth = ctx.measureText(label).width;
          const pillW = textWidth + 22;
          const pillH = labelMode === "all" ? 17 : 20;
          const px = p.screenX - pillW / 2;
          const py = p.screenY - r - pillH - 7;

          ctx.beginPath();
          ctx.roundRect(px, py, pillW, pillH, pillH / 2);
          ctx.fillStyle = palette.labelBg;
          ctx.fill();
          ctx.strokeStyle = palette.labelBorder;
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(px + 9, py + pillH / 2, 3, 0, Math.PI * 2);
          ctx.fillStyle = getSemanticColor(p.node, palette);
          ctx.fill();

          ctx.fillStyle = palette.labelPrimary;
          ctx.textBaseline = "middle";
          ctx.fillText(label, px + 16, py + pillH / 2 + 0.5);
          ctx.restore();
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
    reducedMotion,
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
      cam.rx = Math.max(-1.54, Math.min(1.54, cam.rx + dy * 0.008));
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
