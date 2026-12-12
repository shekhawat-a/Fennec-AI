"use client";

import * as React from "react";
import * as THREE from "three";
import { useReducedMotion } from "framer-motion";
import ForceGraph3D, {
  type ForceGraphMethods,
  type LinkObject,
  type NodeObject,
} from "react-force-graph-3d";
import type { GraphLink, GraphNode } from "@/types/skillproof";
import {
  buildStructured3DLayout,
  Canvas3DFallbackGraph,
  computeProvenanceChain,
} from "@/components/student/Canvas3DFallbackGraph";

export type LegendFilter =
  | "all"
  | "candidate"
  | "category"
  | "verified_skill"
  | "unverified_skill"
  | "project";

export type StudioTheme = "dark" | "light";
export type LabelMode = "smart" | "all" | "minimal";

export type ForceNode = NodeObject<GraphNode> & {
  __tier?: 0 | 1 | 2;
  __targetX?: number;
  __targetY?: number;
  __targetZ?: number;
};
export type ForceLink = LinkObject<GraphNode, GraphLink>;

export interface ForceGraph3DCanvasProps {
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

interface StudioPalette {
  background: string;
  fogColor: string;
  candidate: string;
  candidateRing: string;
  category: string;
  categoryEdge: string;
  verified: string;
  unverified: string;
  unverifiedEdge: string;
  project: string;
  projectEdge: string;
  dimmed: string;
  linkDefault: string;
  linkActive: string;
  linkDimmed: string;
  particle: string;
  spriteBg: string;
  spriteBorder: string;
  spriteText: string;
}

const STUDIO_DARK_PALETTE: StudioPalette = {
  background: "rgba(0,0,0,0)",
  fogColor: "#160B2B",
  candidate: "#FF5C1C",
  candidateRing: "#FDBA74",
  category: "#818CF8",
  categoryEdge: "#C7D2FE",
  verified: "#10B981",
  unverified: "#F59E0B",
  unverifiedEdge: "#FBBF24",
  project: "#8B5CF6",
  projectEdge: "#C4B5FD",
  dimmed: "#4C4462",
  linkDefault: "rgba(196, 181, 253, 0.18)",
  linkActive: "rgba(250, 248, 255, 0.94)",
  linkDimmed: "rgba(157, 145, 184, 0.08)",
  particle: "#34D399",
  spriteBg: "rgba(15, 10, 26, 0.88)",
  spriteBorder: "rgba(167, 139, 250, 0.42)",
  spriteText: "#FFFFFF",
};

const STUDIO_LIGHT_PALETTE: StudioPalette = {
  background: "rgba(0,0,0,0)",
  fogColor: "#F3EEFB",
  candidate: "#FF5C1C",
  candidateRing: "#EA580C",
  category: "#818CF8",
  categoryEdge: "#4338CA",
  verified: "#059669",
  unverified: "#D97706",
  unverifiedEdge: "#B45309",
  project: "#6D28D9",
  projectEdge: "#C4B5FD",
  dimmed: "#9D95AE",
  linkDefault: "rgba(33, 17, 56, 0.18)",
  linkActive: "rgba(109, 40, 217, 0.90)",
  linkDimmed: "rgba(33, 17, 56, 0.07)",
  particle: "#059669",
  spriteBg: "rgba(255, 255, 255, 0.94)",
  spriteBorder: "rgba(109, 40, 217, 0.28)",
  spriteText: "#1A1423",
};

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

function getEndpointId(
  endpoint: string | number | ForceNode | undefined
): string {
  if (endpoint === undefined || endpoint === null) return "";
  if (typeof endpoint === "object") {
    return String(endpoint.id ?? "");
  }
  return String(endpoint);
}

function getSemanticNodeColor(node: GraphNode, palette: StudioPalette): string {
  if (node.group === "candidate") return palette.candidate;
  if (node.group === "category") return palette.category;
  if (node.group === "project") return palette.project;
  return node.is_verified ? palette.verified : palette.unverified;
}

function multiplyColorAlpha(color: string, factor: number): string {
  const match = color.match(/rgba?\(([^)]+)\)/);
  if (!match) return color;
  const values = match[1].split(",").map((value) => value.trim());
  const alpha = values.length === 4 ? Number(values[3]) : 1;
  return `rgba(${values.slice(0, 3).join(", ")}, ${Math.max(
    0,
    Math.min(1, alpha * factor)
  )})`;
}

function computeBaseScale(node: GraphNode): number {
  if (node.group === "candidate") return 5.4;
  if (node.group === "project") return 4.0;
  if (node.group === "category") return 3.5;
  const rawVal = typeof node.val === "number" && node.val > 0 ? node.val : 4;
  return Math.max(2.7, Math.min(4.5, rawVal * 0.62));
}

// Client-only WebGL probe with instant context release
let cachedWebGLSupport: boolean | null = null;
const emptySubscribe = () => () => {};
const getServerWebGLSnapshot = (): boolean | null => null;

function probeWebGLSupport(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const attrs: WebGLContextAttributes = {
      failIfMajorPerformanceCaveat: false,
    };
    const gl =
      (canvas.getContext("webgl2", attrs) as WebGL2RenderingContext | null) ||
      (canvas.getContext("webgl", attrs) as WebGLRenderingContext | null) ||
      (canvas.getContext(
        "experimental-webgl",
        attrs
      ) as WebGLRenderingContext | null);
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function getClientWebGLSnapshot(): boolean | null {
  if (cachedWebGLSupport === null) {
    cachedWebGLSupport = probeWebGLSupport();
  }
  return cachedWebGLSupport;
}

class WebGLErrorBoundary extends React.Component<
  {
    onError: () => void;
    fallback: React.ReactNode;
    children: React.ReactNode;
  },
  { hasError: boolean }
> {
  constructor(props: {
    onError: () => void;
    fallback: React.ReactNode;
    children: React.ReactNode;
  }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

interface MaterialPair {
  active: THREE.Material;
  dimmed: THREE.Material;
}

interface StudioResourceBundle {
  geometries: {
    candidateCore: THREE.BufferGeometry;
    candidateRingOuter: THREE.BufferGeometry;
    candidateRingInner: THREE.BufferGeometry;
    projectOcta: THREE.BufferGeometry;
    projectEdges: THREE.BufferGeometry;
    verifiedSphere: THREE.BufferGeometry;
    unverifiedGlass: THREE.BufferGeometry;
    unverifiedEdges: THREE.BufferGeometry;
    categoryHex: THREE.BufferGeometry;
    categoryEdges: THREE.BufferGeometry;
  };
  materials: {
    candidateCore: MaterialPair;
    candidateRing: MaterialPair;
    projectSolid: MaterialPair;
    projectEdge: MaterialPair;
    verifiedSphere: MaterialPair;
    unverifiedGlass: MaterialPair;
    unverifiedEdge: MaterialPair;
    categorySolid: MaterialPair;
    categoryEdge: MaterialPair;
  };
  dispose: () => void;
}

function createStudioResourceBundle(
  palette: StudioPalette,
  isDark: boolean
): StudioResourceBundle {
  const candidateCore = new THREE.IcosahedronGeometry(1, 0);
  const candidateRingOuter = new THREE.TorusGeometry(1.28, 0.028, 8, 40);
  const candidateRingInner = new THREE.TorusGeometry(1.12, 0.022, 8, 36);

  const projectOcta = new THREE.OctahedronGeometry(1, 0);
  const projectEdges = new THREE.EdgesGeometry(projectOcta);

  const verifiedSphere = new THREE.SphereGeometry(1, 28, 28);

  const unverifiedGlass = new THREE.SphereGeometry(1, 20, 20);
  const unverifiedWireSphere = new THREE.IcosahedronGeometry(1.06, 1);
  const unverifiedEdges = new THREE.EdgesGeometry(unverifiedWireSphere);
  unverifiedWireSphere.dispose();

  const categoryHex = new THREE.CylinderGeometry(1, 1, 0.52, 6);
  const categoryEdges = new THREE.EdgesGeometry(categoryHex);

  const makeDimMat = (color: string, opacity = 0.18) =>
    new THREE.MeshStandardMaterial({
      color,
      roughness: 0.7,
      metalness: 0.1,
      transparent: true,
      opacity,
      depthWrite: false,
    });

  const makeDimLine = (color: string, opacity = 0.16) =>
    new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity,
    });

  const candidateCoreActive = new THREE.MeshPhysicalMaterial({
    color: palette.candidate,
    emissive: palette.candidate,
    emissiveIntensity: isDark ? 0.34 : 0.2,
    metalness: 0.65,
    roughness: 0.22,
    clearcoat: 0.9,
    clearcoatRoughness: 0.15,
  });
  const candidateRingActive = new THREE.MeshStandardMaterial({
    color: palette.candidateRing,
    emissive: palette.candidate,
    emissiveIntensity: isDark ? 0.2 : 0.12,
    metalness: 0.85,
    roughness: 0.2,
  });

  const projectSolidActive = new THREE.MeshPhysicalMaterial({
    color: palette.project,
    emissive: palette.project,
    emissiveIntensity: isDark ? 0.22 : 0.1,
    metalness: 0.55,
    roughness: 0.2,
    clearcoat: 0.85,
    clearcoatRoughness: 0.15,
  });
  const projectEdgeActive = new THREE.LineBasicMaterial({
    color: palette.projectEdge,
    transparent: true,
    opacity: isDark ? 0.84 : 0.74,
  });

  const verifiedSphereActive = new THREE.MeshPhysicalMaterial({
    color: palette.verified,
    emissive: palette.verified,
    emissiveIntensity: isDark ? 0.18 : 0.08,
    metalness: 0.25,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.12,
  });
  const unverifiedGlassActive = new THREE.MeshPhysicalMaterial({
    color: palette.unverified,
    metalness: 0.05,
    roughness: 0.35,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const unverifiedEdgeActive = new THREE.LineBasicMaterial({
    color: palette.unverifiedEdge,
    transparent: true,
    opacity: 0.88,
  });

  const categorySolidActive = new THREE.MeshStandardMaterial({
    color: palette.category,
    metalness: 0.45,
    roughness: 0.36,
  });
  const categoryEdgeActive = new THREE.LineBasicMaterial({
    color: palette.categoryEdge,
    transparent: true,
    opacity: isDark ? 0.58 : 0.55,
  });

  const materials = {
    candidateCore: {
      active: candidateCoreActive,
      dimmed: makeDimMat(palette.dimmed, 0.18),
    },
    candidateRing: {
      active: candidateRingActive,
      dimmed: makeDimMat(palette.dimmed, 0.15),
    },
    projectSolid: {
      active: projectSolidActive,
      dimmed: makeDimMat(palette.dimmed, 0.18),
    },
    projectEdge: {
      active: projectEdgeActive,
      dimmed: makeDimLine(palette.dimmed, 0.15),
    },
    verifiedSphere: {
      active: verifiedSphereActive,
      dimmed: makeDimMat(palette.dimmed, 0.18),
    },
    unverifiedGlass: {
      active: unverifiedGlassActive,
      dimmed: makeDimMat(palette.dimmed, 0.12),
    },
    unverifiedEdge: {
      active: unverifiedEdgeActive,
      dimmed: makeDimLine(palette.dimmed, 0.14),
    },
    categorySolid: {
      active: categorySolidActive,
      dimmed: makeDimMat(palette.dimmed, 0.18),
    },
    categoryEdge: {
      active: categoryEdgeActive,
      dimmed: makeDimLine(palette.dimmed, 0.14),
    },
  };

  const geometries = {
    candidateCore,
    candidateRingOuter,
    candidateRingInner,
    projectOcta,
    projectEdges,
    verifiedSphere,
    unverifiedGlass,
    unverifiedEdges,
    categoryHex,
    categoryEdges,
  };

  const dispose = () => {
    Object.values(geometries).forEach((g) => g.dispose());
    Object.values(materials).forEach((pair) => {
      pair.active.dispose();
      pair.dimmed.dispose();
    });
  };

  return { geometries, materials, dispose };
}

function createRetinaLabelSprite(
  label: string,
  dotColor: string,
  bgColor: string,
  borderColor: string,
  textColor: string,
  fontPx = 22
): {
  sprite: THREE.Sprite;
  texture: THREE.CanvasTexture;
  material: THREE.SpriteMaterial;
  aspect: number;
} {
  const truncated = label.length > 26 ? `${label.slice(0, 24)}…` : label;
  const dpr = 2;
  const padX = 14;
  const heightPx = Math.round(fontPx * 1.75);

  const canvas = document.createElement("canvas");
  const measureCtx = canvas.getContext("2d");
  const fontSpec = `500 ${fontPx}px Inter, system-ui, sans-serif`;
  let textW = truncated.length * 13;
  if (measureCtx) {
    measureCtx.font = fontSpec;
    textW = Math.ceil(measureCtx.measureText(truncated).width);
  }

  const hasDot = dotColor !== "none";
  const widthPx = Math.max(96, textW + padX * 2 + (hasDot ? 22 : 0));
  canvas.width = widthPx * dpr;
  canvas.height = heightPx * dpr;

  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.scale(dpr, dpr);
    const r = heightPx / 2;

    ctx.beginPath();
    ctx.roundRect(1, 1, widthPx - 2, heightPx - 2, r - 1);
    ctx.fillStyle = bgColor;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = borderColor;
    ctx.stroke();

    if (hasDot) {
      ctx.beginPath();
      ctx.arc(padX + 3, heightPx / 2, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = dotColor;
      ctx.fill();
    }

    ctx.font = fontSpec;
    ctx.fillStyle = textColor;
    ctx.textBaseline = "middle";
    ctx.fillText(truncated, padX + (hasDot ? 14 : 0), heightPx / 2 + 0.5);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });

  const sprite = new THREE.Sprite(material);
  sprite.renderOrder = 10;
  return { sprite, texture, material, aspect: widthPx / heightPx };
}

interface NodeVisualRecord {
  node: GraphNode;
  group: THREE.Group;
  baseScale: number;
  parts: Array<{
    obj: THREE.Mesh | THREE.LineSegments;
    pair: MaterialPair;
    active: THREE.Material;
    dimmed: THREE.Material;
  }>;
  sprite: THREE.Sprite;
  aspect: number;
}

interface ForceGraph3DInnerProps {
  fgRef: React.MutableRefObject<
    ForceGraphMethods<ForceNode, ForceLink> | undefined
  >;
  palette: StudioPalette;
  isDark: boolean;
  autoOrbit: boolean;
  reducedMotion: boolean;
  hasSelectionOrHover: boolean;
  gyroRingsRef: React.MutableRefObject<
    Array<{ ringA: THREE.Object3D; ringB: THREE.Object3D }>
  >;
  graphData: { nodes: ForceNode[]; links: ForceLink[] };
  onContextLost: () => void;
  props: React.ComponentProps<typeof ForceGraph3D<ForceNode, ForceLink>>;
}

function createRadialSpriteTexture(
  innerColor: string,
  outerColor: string,
  size = 64
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.45, innerColor);
    grad.addColorStop(1, outerColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function ForceGraph3DInner({
  fgRef,
  palette,
  isDark,
  autoOrbit,
  reducedMotion,
  hasSelectionOrHover,
  gyroRingsRef,
  graphData,
  onContextLost,
  props,
}: ForceGraph3DInnerProps) {
  const isUserInteractingRef = React.useRef(false);
  const autoResumeTimerRef = React.useRef<number | null>(null);
  const autoOrbitConfigRef = React.useRef({
    autoOrbit,
    hasSelectionOrHover,
    reducedMotion,
  });

  React.useEffect(() => {
    autoOrbitConfigRef.current = { autoOrbit, hasSelectionOrHover, reducedMotion };
  }, [autoOrbit, hasSelectionOrHover, reducedMotion]);

  // Configure 3-tier custom radial d3-force when graphData changes
  React.useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;

    const chargeForce = fg.d3Force("charge") as
      | { strength?: (val: number) => void; distanceMax?: (d: number) => void }
      | undefined;
    chargeForce?.strength?.(-38);
    chargeForce?.distanceMax?.(245);

    const linkForce = fg.d3Force("link") as
      | { distance?: (val: number) => void; strength?: (val: number) => void }
      | undefined;
    linkForce?.distance?.(68);
    linkForce?.strength?.(0.06);

    const radialTierForce = (alpha: number) => {
      const k = alpha * 0.48;
      for (const n of graphData.nodes) {
        if (
          typeof n.__targetX === "number" &&
          typeof n.__targetY === "number" &&
          typeof n.__targetZ === "number" &&
          n.__tier !== 0
        ) {
          n.vx = (n.vx ?? 0) + (n.__targetX - (n.x ?? 0)) * k;
          n.vy = (n.vy ?? 0) + (n.__targetY - (n.y ?? 0)) * k;
          n.vz = (n.vz ?? 0) + (n.__targetZ - (n.z ?? 0)) * k;
        }
      }
    };

    fg.d3Force(
      "radialTier",
      radialTierForce as unknown as Parameters<typeof fg.d3Force>[1]
    );
    fg.d3ReheatSimulation();
  }, [fgRef, graphData]);

  // Studio lighting, spherical orbital arcs, ambient dust & cleanup
  React.useEffect(() => {
    const fg = fgRef.current;
    const renderer = fg?.renderer?.();
    const scene = fg?.scene?.();
    const domEl = renderer?.domElement;
    const ctrl = fg?.controls?.() as
      | {
          enableDamping?: boolean;
          dampingFactor?: number;
          autoRotate?: boolean;
          autoRotateSpeed?: number;
          minPolarAngle?: number;
          maxPolarAngle?: number;
          addEventListener?: (type: string, listener: () => void) => void;
          removeEventListener?: (type: string, listener: () => void) => void;
        }
      | undefined;

    let isUnmounting = false;

    const handleContextLost = (event: Event) => {
      if (isUnmounting) return;
      event.preventDefault();
      onContextLost();
    };
    domEl?.addEventListener("webglcontextlost", handleContextLost);

    if (renderer) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = isDark ? 1.12 : 1.04;
      renderer.setClearColor(0x000000, 0);
    }

    const studioGroup = new THREE.Group();
    studioGroup.name = "skillproof-studio-env";
    const envDisposables: Array<{ dispose: () => void }> = [];
    let ambientPoints: THREE.Points | null = null;

    if (scene) {
      scene.background = null;

      const ambient = new THREE.AmbientLight(0xffffff, isDark ? 0.74 : 1.05);
      const keyLight = new THREE.DirectionalLight(
        0xfff1e6,
        isDark ? 1.85 : 1.55
      );
      keyLight.position.set(140, 220, 160);

      const rimLight = new THREE.DirectionalLight(
        0xa78bfa,
        isDark ? 1.65 : 1.1
      );
      rimLight.position.set(-160, 90, -140);

      const corePoint = new THREE.PointLight(
        0xff5c1c,
        isDark ? 1.35 : 0.75,
        420
      );
      corePoint.position.set(0, 35, 0);

      studioGroup.add(ambient, keyLight, rimLight, corePoint);

      // Far-Field 3D Ambient Depth Particles (140 points in wide spherical shell r = 260..460)
      const dustCount = 140;
      const dustPositions = new Float32Array(dustCount * 3);
      const goldenAngle = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < dustCount; i += 1) {
        const yNorm = 1 - (i / (dustCount - 1)) * 2;
        const rAtY = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
        const theta = goldenAngle * i * 1.37;
        const rShell = 260 + ((i * 53) % 200);
        dustPositions[i * 3] = Math.cos(theta) * rAtY * rShell;
        dustPositions[i * 3 + 1] = yNorm * rShell * 0.85;
        dustPositions[i * 3 + 2] = Math.sin(theta) * rAtY * rShell;
      }
      const particleGeo = new THREE.BufferGeometry();
      particleGeo.setAttribute(
        "position",
        new THREE.BufferAttribute(dustPositions, 3)
      );
      const particleTex = createRadialSpriteTexture(
        "rgba(255,255,255,1)",
        "rgba(255,255,255,0)",
        64
      );
      const particleMat = new THREE.PointsMaterial({
        map: particleTex,
        color: isDark ? 0xc4b5fd : 0x7c3aed,
        size: isDark ? 4.4 : 3.8,
        sizeAttenuation: true,
        transparent: true,
        opacity: isDark ? 0.28 : 0.18,
        depthWrite: false,
      });
      ambientPoints = new THREE.Points(particleGeo, particleMat);
      ambientPoints.renderOrder = -2;
      envDisposables.push(particleGeo, particleTex, particleMat);
      studioGroup.add(ambientPoints);

      // Three faint, tilted spherical orbital arcs replace the flat tier rings.
      const arcGeometry = new THREE.TorusGeometry(188, 0.34, 4, 144);
      const arcMaterial = new THREE.MeshBasicMaterial({
        color: isDark ? 0xa78bfa : 0x7c3aed,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
      });
      envDisposables.push(arcGeometry, arcMaterial);
      const arcRotations = [
        [0.18, 0.24, 0.04],
        [1.12, -0.34, 0.28],
        [-0.74, 0.82, -0.42],
      ];
      for (const [rx, ry, rz] of arcRotations) {
        const arc = new THREE.Mesh(arcGeometry, arcMaterial);
        arc.rotation.set(rx, ry, rz);
        studioGroup.add(arc);
      }

      scene.add(studioGroup);
      scene.fog = new THREE.FogExp2(palette.fogColor, 0.0012);
    }

    const syncAutoRotate = () => {
      if (!ctrl) return;
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;
      const cfg = autoOrbitConfigRef.current;
      ctrl.autoRotate =
        cfg.autoOrbit &&
        !cfg.hasSelectionOrHover &&
        !isUserInteractingRef.current &&
        !cfg.reducedMotion &&
        !reduced;
    };

    const handleControlStart = () => {
      if (autoResumeTimerRef.current !== null) {
        window.clearTimeout(autoResumeTimerRef.current);
        autoResumeTimerRef.current = null;
      }
      isUserInteractingRef.current = true;
      syncAutoRotate();
    };

    const handleControlEnd = () => {
      if (autoResumeTimerRef.current !== null) {
        window.clearTimeout(autoResumeTimerRef.current);
      }
      autoResumeTimerRef.current = window.setTimeout(() => {
        isUserInteractingRef.current = false;
        syncAutoRotate();
      }, 2000);
    };

    if (ctrl) {
      ctrl.enableDamping = true;
      ctrl.dampingFactor = 0.08;
      ctrl.autoRotateSpeed = 0.5;
      ctrl.minPolarAngle = 0.015;
      ctrl.maxPolarAngle = Math.PI - 0.015;
      ctrl.addEventListener?.("start", handleControlStart);
      ctrl.addEventListener?.("end", handleControlEnd);
      syncAutoRotate();
    }

    let gyroRaf = 0;
    let prevTs = performance.now();
    const camera = fg?.camera() as THREE.PerspectiveCamera | undefined;
    let orbitBaseY: number | null = null;

    const animateGyros = (now: number) => {
      const dt = Math.min(0.05, (now - prevTs) / 1000);
      prevTs = now;
      const orbitConfig = autoOrbitConfigRef.current;
      const shouldAnimateOrbit =
        !orbitConfig.reducedMotion &&
        orbitConfig.autoOrbit &&
        !orbitConfig.hasSelectionOrHover &&
        !isUserInteractingRef.current;
      if (shouldAnimateOrbit) {
        if (camera) {
          if (orbitBaseY === null) orbitBaseY = camera.position.y;
          camera.position.y =
            orbitBaseY +
            Math.sin(now * 0.00016) *
              Math.max(1, camera.position.length()) *
              0.035;
        }
        if (ambientPoints) {
          ambientPoints.rotation.y += dt * 0.015;
        }
        for (const pair of gyroRingsRef.current) {
          pair.ringA.rotation.z += dt * 0.55;
          pair.ringA.rotation.x += dt * 0.22;
          pair.ringB.rotation.y -= dt * 0.62;
          pair.ringB.rotation.z -= dt * 0.18;
        }
      } else if (camera) {
        orbitBaseY = camera.position.y;
      }
      gyroRaf = window.requestAnimationFrame(animateGyros);
    };
    gyroRaf = window.requestAnimationFrame(animateGyros);

    return () => {
      isUnmounting = true;
      window.cancelAnimationFrame(gyroRaf);
      if (autoResumeTimerRef.current !== null) {
        window.clearTimeout(autoResumeTimerRef.current);
        autoResumeTimerRef.current = null;
      }
      ctrl?.removeEventListener?.("start", handleControlStart);
      ctrl?.removeEventListener?.("end", handleControlEnd);
      domEl?.removeEventListener("webglcontextlost", handleContextLost);

      if (scene) {
        scene.remove(studioGroup);
        scene.fog = null;
      }
      envDisposables.forEach((d) => d.dispose());

      if (renderer) {
        try {
          renderer.dispose();
          renderer.forceContextLoss();
        } catch {
          // Ignore errors if browser context is already reclaimed
        }
      }
    };
  }, [fgRef, palette, isDark, gyroRingsRef, onContextLost]);

  React.useEffect(() => {
    const ctrl = fgRef.current?.controls?.() as
      | { autoRotate?: boolean; autoRotateSpeed?: number }
      | undefined;
    if (!ctrl) return;
    const reduced =
      reducedMotion ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    ctrl.autoRotateSpeed = 0.5;
    ctrl.autoRotate =
      autoOrbit &&
      !hasSelectionOrHover &&
      !isUserInteractingRef.current &&
      !reduced;
  }, [fgRef, autoOrbit, hasSelectionOrHover, reducedMotion]);

  return <ForceGraph3D ref={fgRef} {...props} />;
}

export function ForceGraph3DCanvas({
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
}: ForceGraph3DCanvasProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const isDark = studioTheme === "dark";
  const palette = isDark ? STUDIO_DARK_PALETTE : STUDIO_LIGHT_PALETTE;

  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const fgRef = React.useRef<
    ForceGraphMethods<ForceNode, ForceLink> | undefined
  >(undefined);
  const hasInitialFitRef = React.useRef(false);
  const cameraAnimRef = React.useRef<number | null>(null);

  const nodeVisualsRef = React.useRef<Map<string, NodeVisualRecord>>(new Map());
  const spriteDisposablesRef = React.useRef<Array<{ dispose: () => void }>>([]);
  const linkDepthVectorsRef = React.useRef({
    direction: new THREE.Vector3(),
    midpoint: new THREE.Vector3(),
  });
  const gyroRingsRef = React.useRef<
    Array<{ ringA: THREE.Object3D; ringB: THREE.Object3D }>
  >([]);

  const cancelCameraAnim = React.useCallback(() => {
    if (cameraAnimRef.current !== null) {
      window.cancelAnimationFrame(cameraAnimRef.current);
      cameraAnimRef.current = null;
    }
  }, []);

  React.useEffect(() => cancelCameraAnim, [cancelCameraAnim]);

  const webglSupported = React.useSyncExternalStore(
    emptySubscribe,
    getClientWebGLSnapshot,
    getServerWebGLSnapshot
  );
  const [webglFailed, setWebglFailed] = React.useState(false);
  const [dimensions, setDimensions] = React.useState<{
    width: number;
    height: number;
  }>({ width: 0, height: 0 });
  const [hoveredNodeId, setHoveredNodeId] = React.useState<string | null>(null);

  const resourceBundle = React.useMemo(
    () => createStudioResourceBundle(palette, isDark),
    [palette, isDark]
  );

  React.useEffect(() => {
    return () => {
      resourceBundle.dispose();
    };
  }, [resourceBundle]);

  const clearSpriteDisposables = React.useCallback(() => {
    nodeVisualsRef.current.forEach((record) => {
      record.parts.forEach((part) => {
        part.active.dispose();
        part.dimmed.dispose();
      });
    });
    spriteDisposablesRef.current.forEach((d) => d.dispose());
    spriteDisposablesRef.current = [];
    nodeVisualsRef.current.clear();
    gyroRingsRef.current = [];
  }, []);

  React.useEffect(() => clearSpriteDisposables, [clearSpriteDisposables]);

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const nextWidth = Math.max(0, Math.floor(rect.width));
      const nextHeight = Math.max(0, Math.floor(rect.height));
      setDimensions((prev) =>
        prev.width === nextWidth && prev.height === nextHeight
          ? prev
          : { width: nextWidth, height: nextHeight }
      );
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isExpanded, webglSupported, webglFailed]);

  // Build 3-tier structured coordinates + adjacency map
  const { graphData, adjacency, nodeById } = React.useMemo(() => {
    const baseFiltered = nodes.filter((node) =>
      matchesLegendFilter(node, legendFilter)
    );
    const allowedIds = new Set(baseFiltered.map((n) => n.id));
    const adj = new Map<string, Set<string>>();
    const rawMap = new Map<string, GraphNode>();

    for (const n of baseFiltered) {
      adj.set(n.id, new Set());
      rawMap.set(n.id, n);
    }

    const safeLinks: ForceLink[] = [];
    const prunedRawLinks: GraphLink[] = [];
    for (const link of links) {
      const src = String(link.source);
      const tgt = String(link.target);
      if (!allowedIds.has(src) || !allowedIds.has(tgt)) continue;
      safeLinks.push({ ...link, source: src, target: tgt });
      prunedRawLinks.push({ ...link, source: src, target: tgt });
      adj.get(src)?.add(tgt);
      adj.get(tgt)?.add(src);
    }

    const structured = buildStructured3DLayout(baseFiltered, prunedRawLinks);
    const structuredMap = new Map(structured.map((s) => [s.node.id, s]));

    const filteredNodes: ForceNode[] = baseFiltered.map((node) => {
      const layout = structuredMap.get(node.id);
      const x = layout?.x ?? 0;
      const y = layout?.y ?? 0;
      const z = layout?.z ?? 0;
      const tier = layout?.tier ?? 2;
      const forceNode: ForceNode = {
        ...node,
        x,
        y,
        z,
        __tier: tier,
        __targetX: x,
        __targetY: y,
        __targetZ: z,
      };
      if (tier === 0) {
        forceNode.fx = x;
        forceNode.fy = y;
        forceNode.fz = z;
      }
      return forceNode;
    });

    return {
      graphData: { nodes: filteredNodes, links: safeLinks },
      adjacency: adj,
      nodeById: rawMap,
    };
  }, [nodes, links, legendFilter]);
  const forceNodeById = React.useMemo(
    () => new Map(graphData.nodes.map((node) => [node.id, node])),
    [graphData]
  );

  React.useEffect(() => {
    return () => {
      clearSpriteDisposables();
    };
  }, [graphData, resourceBundle, clearSpriteDisposables]);

  React.useEffect(() => {
    hasInitialFitRef.current = false;
  }, [graphData]);

  // Trigger instant zoomToFit when Reset View HUD button is pressed (0ms avoids tween.js t.remove crash)
  React.useEffect(() => {
    if (resetNonce === 0) return;
    cancelCameraAnim();
    fgRef.current?.zoomToFit(0, 48);
  }, [resetNonce, cancelCameraAnim]);

  const flyToNode = React.useCallback(
    (node: ForceNode) => {
      const fg = fgRef.current;
      if (!fg) return;
      cancelCameraAnim();

      const x = typeof node.x === "number" ? node.x : 0;
      const y = typeof node.y === "number" ? node.y : 0;
      const z = typeof node.z === "number" ? node.z : 0;
      const hypot = Math.hypot(x, y, z);
      const distance = 190;
      const targetPos =
        hypot > 1
          ? {
              x: x * (1 + distance / hypot),
              y: y * (1 + distance / hypot),
              z: z * (1 + distance / hypot),
            }
          : { x: 0, y: 0, z: distance };
      const targetLookAt = { x, y, z };

      const cam = fg.camera() as
        | { position?: { x: number; y: number; z: number } }
        | undefined;
      const ctrl = fg.controls() as
        | { target?: { x: number; y: number; z: number } }
        | undefined;

      if (!cam?.position) {
        fg.cameraPosition(targetPos, targetLookAt, 0);
        return;
      }

      const startPos = {
        x: cam.position.x,
        y: cam.position.y,
        z: cam.position.z,
      };
      const startLookAt = ctrl?.target
        ? { x: ctrl.target.x, y: ctrl.target.y, z: ctrl.target.z }
        : { x: 0, y: 0, z: 0 };

      const durationMs = 650;
      const startTime = performance.now();
      const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

      const step = (now: number) => {
        const activeFg = fgRef.current;
        if (!activeFg) {
          cameraAnimRef.current = null;
          return;
        }
        const rawT = Math.min(1, (now - startTime) / durationMs);
        const t = easeOutCubic(rawT);

        const pos = {
          x: startPos.x + (targetPos.x - startPos.x) * t,
          y: startPos.y + (targetPos.y - startPos.y) * t,
          z: startPos.z + (targetPos.z - startPos.z) * t,
        };
        const lookAt = {
          x: startLookAt.x + (targetLookAt.x - startLookAt.x) * t,
          y: startLookAt.y + (targetLookAt.y - startLookAt.y) * t,
          z: startLookAt.z + (targetLookAt.z - startLookAt.z) * t,
        };

        activeFg.cameraPosition(pos, lookAt, 0);

        if (rawT < 1) {
          cameraAnimRef.current = window.requestAnimationFrame(step);
        } else {
          cameraAnimRef.current = null;
        }
      };

      cameraAnimRef.current = window.requestAnimationFrame(step);
    },
    [cancelCameraAnim]
  );

  // Fly camera when selectedNodeId changes (including Quick-Jump Search & Drawer clicks)
  React.useEffect(() => {
    if (!selectedNodeId) return;
    const target = graphData.nodes.find((n) => n.id === selectedNodeId);
    if (target) {
      flyToNode(target);
    }
  }, [selectedNodeId, graphData, flyToNode]);

  const activeFocusId = React.useMemo(() => {
    if (!focusMode) return null;
    const candidate = hoveredNodeId ?? selectedNodeId;
    if (!candidate) return null;
    return nodeById.has(candidate) ? candidate : null;
  }, [focusMode, hoveredNodeId, selectedNodeId, nodeById]);

  const { chainNodes, chainEdges } = React.useMemo(
    () => computeProvenanceChain(activeFocusId, nodeById, adjacency),
    [activeFocusId, nodeById, adjacency]
  );

  const labelAnchorId = hoveredNodeId ?? selectedNodeId;
  const { chainNodes: anchorChain } = React.useMemo(
    () => computeProvenanceChain(labelAnchorId, nodeById, adjacency),
    [labelAnchorId, nodeById, adjacency]
  );

  const isNodeFocused = React.useCallback(
    (nodeId: string): boolean => {
      if (!activeFocusId) return true;
      return chainNodes.has(nodeId);
    },
    [activeFocusId, chainNodes]
  );

  const isLinkFocused = React.useCallback(
    (link: ForceLink): boolean => {
      if (!activeFocusId) return false;
      const src = getEndpointId(link.source);
      const tgt = getEndpointId(link.target);
      const key = src < tgt ? `${src}::${tgt}` : `${tgt}::${src}`;
      return chainEdges.has(key);
    },
    [activeFocusId, chainEdges]
  );

  const isVerifiedProofLink = React.useCallback(
    (link: ForceLink): boolean => {
      const src = nodeById.get(getEndpointId(link.source));
      const tgt = nodeById.get(getEndpointId(link.target));
      if (!src || !tgt) return false;
      if (src.group === "skill" && src.is_verified === true) return true;
      if (tgt.group === "skill" && tgt.is_verified === true) return true;
      return false;
    },
    [nodeById]
  );

  const getLinkDepthOpacity = React.useCallback(
    (link: ForceLink) => {
      const source = forceNodeById.get(getEndpointId(link.source));
      const target = forceNodeById.get(getEndpointId(link.target));
      const camera = fgRef.current?.camera();
      if (!source || !target || !camera) return 1;
      const { direction, midpoint } = linkDepthVectorsRef.current;
      camera.getWorldDirection(direction).negate();
      midpoint.set(
        ((source.x ?? 0) + (target.x ?? 0)) * 0.5,
        ((source.y ?? 0) + (target.y ?? 0)) * 0.5,
        ((source.z ?? 0) + (target.z ?? 0)) * 0.5
      );
      const frontness = midpoint.normalize().dot(direction);
      return frontness < 0 ? 0.28 + 0.22 * (frontness + 1) : 1;
    },
    [forceNodeById]
  );

  // Update node materials, scale & Retina Sprite pill labels in-place
  React.useEffect(() => {
    nodeVisualsRef.current.forEach((record, id) => {
      const focused = isNodeFocused(id);
      const isSelected = id === selectedNodeId;
      const isHovered = id === hoveredNodeId;

      for (const part of record.parts) {
        part.obj.material = focused ? part.active : part.dimmed;
      }

      const scaleFactor = isSelected ? 1.28 : isHovered ? 1.18 : 1.0;
      record.group.scale.setScalar(record.baseScale * scaleFactor);

      record.sprite.visible = false;
    });
  }, [
    activeFocusId,
    chainNodes,
    selectedNodeId,
    hoveredNodeId,
    isNodeFocused,
    graphData,
  ]);

  React.useEffect(() => {
    if (!webglSupported || webglFailed) return;
    let rafId = 0;
    const towardCamera = new THREE.Vector3();
    const worldPosition = new THREE.Vector3();
    const labelPosition = new THREE.Vector3();
    const cameraPositionLocal = new THREE.Vector3();
    const radialDirection = new THREE.Vector3();
    const occupied: Array<{ left: number; right: number; top: number; bottom: number }> = [];
    const acceptedLimit = activeFocusId ? 48 : 12;
    const nodeById = new Map(graphData.nodes.map((node) => [node.id, node]));

    const intersects = (
      a: { left: number; right: number; top: number; bottom: number },
      b: { left: number; right: number; top: number; bottom: number }
    ) =>
      a.left < b.right &&
      a.right > b.left &&
      a.top < b.bottom &&
      a.bottom > b.top;

    const updateLabels = () => {
      rafId = window.requestAnimationFrame(updateLabels);
      const fg = fgRef.current;
      const camera = fg?.camera();
      if (!fg || !camera) return;

      camera.updateMatrixWorld();
      camera.getWorldDirection(towardCamera).negate();
      const height = dimensions.height;
      const width = dimensions.width;
      if (width <= 0 || height <= 0) return;
      const fov = (camera as THREE.PerspectiveCamera).fov ?? 40;
      const candidates: Array<{
        record: NodeVisualRecord;
        id: string;
        priority: number;
        depth: number;
        frontness: number;
        rect: { left: number; right: number; top: number; bottom: number };
      }> = [];

      for (const [id, record] of nodeVisualsRef.current) {
        const node = nodeById.get(id);
        if (!node) {
          record.sprite.visible = false;
          continue;
        }

        worldPosition.set(node.x ?? 0, node.y ?? 0, node.z ?? 0);
        cameraPositionLocal.copy(worldPosition).applyMatrix4(camera.matrixWorldInverse);
        const depth = -cameraPositionLocal.z;
        const frontness = radialDirection.copy(worldPosition).normalize().dot(towardCamera);
        const depthOpacity =
          frontness < 0 ? 0.28 + 0.22 * (frontness + 1) : 1;
        const isDimmedByFocus = Boolean(activeFocusId && !chainNodes.has(id));
        const objectOpacity = depthOpacity * (isDimmedByFocus ? 0.15 : 1);
        for (const part of record.parts) {
          const material = part.obj.material as THREE.Material;
          const baseOpacity = material.userData.graphBaseOpacity;
          if (typeof baseOpacity === "number") {
            material.opacity = baseOpacity * objectOpacity;
          }
        }

        if (!isNodeFocused(id) || depth <= 0) {
          record.sprite.visible = false;
          continue;
        }

        const selectedOrHovered = id === selectedNodeId || id === hoveredNodeId;
        const isNeighbor = anchorChain.has(id) && !selectedOrHovered;
        const isCandidate = node.group === "candidate";
        const isHub = node.group === "project" || node.group === "category";
        const isSkill = node.group === "skill";
        const included =
          labelMode === "all" ||
          selectedOrHovered ||
          isNeighbor ||
          isCandidate ||
          (labelMode === "smart" &&
            (isHub || (isSkill && node.is_verified === true)));
        if (!included) {
          record.sprite.visible = false;
          continue;
        }

        const priority = selectedOrHovered
          ? 0
          : isNeighbor
            ? 1
            : isCandidate
              ? 2
              : isHub
                ? 3
                : 4;
        if (labelMode === "smart" && frontness < 0 && priority > 1) {
          record.sprite.visible = false;
          continue;
        }

        labelPosition.copy(worldPosition);
        labelPosition.y += record.baseScale * 1.95 + 3.1;
        labelPosition.project(camera);
        const screenX = (labelPosition.x + 1) * width * 0.5;
        const screenY = (1 - labelPosition.y) * height * 0.5;
        const pixelsPerWorldUnit =
          height / (2 * Math.tan((fov * Math.PI) / 360) * depth);
        const labelWorldHeight = labelMode === "all" ? 13 : 18;
        const labelWidth = record.aspect * labelWorldHeight * pixelsPerWorldUnit + 10;
        const labelHeight = labelWorldHeight * pixelsPerWorldUnit + 10;
        const rect = {
          left: screenX - labelWidth / 2,
          right: screenX + labelWidth / 2,
          top: screenY - labelHeight / 2,
          bottom: screenY + labelHeight / 2,
        };
        if (
          rect.right < 0 ||
          rect.left > width ||
          rect.bottom < 0 ||
          rect.top > height
        ) {
          record.sprite.visible = false;
          continue;
        }

        candidates.push({ record, id, priority, depth, frontness, rect });
      }

      candidates.sort((a, b) => a.priority - b.priority || a.depth - b.depth);
      occupied.length = 0;
      let acceptedCount = 0;
      for (const candidate of candidates) {
        if (labelMode !== "all" && acceptedCount >= acceptedLimit) {
          candidate.record.sprite.visible = false;
          continue;
        }
        if (occupied.some((rect) => intersects(rect, candidate.rect))) {
          candidate.record.sprite.visible = false;
          continue;
        }
        candidate.record.sprite.visible = true;
        const material = candidate.record.sprite.material as THREE.SpriteMaterial;
        const labelWorldHeight = labelMode === "all" ? 13 : 18;
        candidate.record.sprite.scale.set(
          (candidate.record.aspect * labelWorldHeight) / candidate.record.baseScale,
          labelWorldHeight / candidate.record.baseScale,
          1
        );
        material.opacity =
          candidate.priority <= 1
            ? 1
            : labelMode === "all" && candidate.frontness < 0
              ? 0.28 + Math.min(0.22, Math.abs(candidate.frontness) * 0.22)
              : 1;
        occupied.push(candidate.rect);
        acceptedCount += 1;
      }
    };

    updateLabels();
    return () => window.cancelAnimationFrame(rafId);
  }, [
    activeFocusId,
    anchorChain,
    chainNodes,
    dimensions,
    graphData,
    hoveredNodeId,
    isNodeFocused,
    labelMode,
    selectedNodeId,
    webglFailed,
    webglSupported,
  ]);

  const buildNodeThreeObject = React.useCallback(
    (node: ForceNode): THREE.Object3D => {
      const existing = nodeVisualsRef.current.get(node.id);
      if (existing) {
        return existing.group;
      }

      const { geometries: geo, materials: mat } = resourceBundle;
      const group = new THREE.Group();
      const baseScale = computeBaseScale(node);
      group.scale.setScalar(baseScale);

      const parts: NodeVisualRecord["parts"] = [];
      const addPart = (
        obj: THREE.Mesh | THREE.LineSegments,
        pair: MaterialPair
      ) => {
        const active = pair.active.clone();
        const dimmed = pair.dimmed.clone();
        active.transparent = true;
        active.depthWrite = false;
        dimmed.transparent = true;
        dimmed.depthWrite = false;
        active.userData.graphBaseOpacity = active.opacity;
        dimmed.userData.graphBaseOpacity = dimmed.opacity;
        parts.push({ obj, pair, active, dimmed });
      };

      if (node.group === "candidate") {
        const core = new THREE.Mesh(geo.candidateCore, mat.candidateCore.active);
        const ringA = new THREE.Mesh(
          geo.candidateRingOuter,
          mat.candidateRing.active
        );
        ringA.rotation.x = Math.PI * 0.34;
        ringA.rotation.y = Math.PI * 0.16;

        const ringB = new THREE.Mesh(
          geo.candidateRingInner,
          mat.candidateRing.active
        );
        ringB.rotation.x = -Math.PI * 0.28;
        ringB.rotation.z = Math.PI * 0.38;

        group.add(core, ringA, ringB);
        addPart(core, mat.candidateCore);
        addPart(ringA, mat.candidateRing);
        addPart(ringB, mat.candidateRing);
        gyroRingsRef.current.push({ ringA, ringB });
      } else if (node.group === "project") {
        const crystal = new THREE.Mesh(geo.projectOcta, mat.projectSolid.active);
        const edges = new THREE.LineSegments(
          geo.projectEdges,
          mat.projectEdge.active
        );
        group.add(crystal, edges);
        addPart(crystal, mat.projectSolid);
        addPart(edges, mat.projectEdge);
      } else if (node.group === "skill" && node.is_verified) {
        const sphere = new THREE.Mesh(
          geo.verifiedSphere,
          mat.verifiedSphere.active
        );
        group.add(sphere);
        addPart(sphere, mat.verifiedSphere);
      } else if (node.group === "skill") {
        const glass = new THREE.Mesh(
          geo.unverifiedGlass,
          mat.unverifiedGlass.active
        );
        const wireframe = new THREE.LineSegments(
          geo.unverifiedEdges,
          mat.unverifiedEdge.active
        );
        group.add(glass, wireframe);
        addPart(glass, mat.unverifiedGlass);
        addPart(wireframe, mat.unverifiedEdge);
      } else {
        const hex = new THREE.Mesh(geo.categoryHex, mat.categorySolid.active);
        const hexEdges = new THREE.LineSegments(
          geo.categoryEdges,
          mat.categoryEdge.active
        );
        group.add(hex, hexEdges);
        addPart(hex, mat.categorySolid);
        addPart(hexEdges, mat.categoryEdge);
      }

      const dotColor = getSemanticNodeColor(node, palette);
      const { sprite, texture, material: spriteMat, aspect } =
        createRetinaLabelSprite(
          node.label,
          dotColor,
          palette.spriteBg,
          palette.spriteBorder,
          palette.spriteText
        );
      spriteDisposablesRef.current.push(texture, spriteMat);

      const worldHeight = 5.8;
      sprite.scale.set(
        (aspect * worldHeight) / baseScale,
        worldHeight / baseScale,
        1
      );
      sprite.position.set(0, 1.95 + 3.1 / baseScale, 0);
      sprite.visible =
        node.group === "candidate" ||
        node.group === "project" ||
        node.group === "category" ||
        (node.group === "skill" && node.is_verified === true);
      group.add(sprite);

      nodeVisualsRef.current.set(node.id, {
        node,
        group,
        baseScale,
        parts,
        sprite,
        aspect,
      });

      return group;
    },
    [resourceBundle, palette]
  );

  const handleWebGLFailure = React.useCallback(() => {
    setWebglFailed(true);
  }, []);

  if (webglSupported === null) {
    return (
      <div
        className={`flex w-full items-center justify-center bg-transparent ${
          isExpanded ? "h-screen" : "min-h-[540px] lg:min-h-[600px]"
        }`}
      >
        <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
          Initializing 3D Skill Graph Studio...
        </span>
      </div>
    );
  }

  const fallbackElement = (
    <Canvas3DFallbackGraph
      nodes={nodes}
      links={links}
      legendFilter={legendFilter}
      focusMode={focusMode}
      labelMode={labelMode}
      selectedNodeId={selectedNodeId}
      onSelectNode={onSelectNode}
      onHoverNode={onHoverNode}
      resetNonce={resetNonce}
      isExpanded={isExpanded}
      studioTheme={studioTheme}
      autoOrbit={autoOrbit}
    />
  );

  if (!webglSupported || webglFailed) {
    return fallbackElement;
  }

  return (
    <div
      ref={containerRef}
      className={`relative w-full overflow-hidden bg-transparent transition-[min-height] duration-200 ${
        isExpanded ? "h-screen" : "min-h-[540px] lg:min-h-[600px]"
      }`}
    >
      {dimensions.width > 0 && dimensions.height > 0 ? (
        <WebGLErrorBoundary
          onError={handleWebGLFailure}
          fallback={fallbackElement}
        >
          <ForceGraph3DInner
            fgRef={fgRef}
            palette={palette}
            isDark={isDark}
            autoOrbit={autoOrbit}
            reducedMotion={reducedMotion}
            hasSelectionOrHover={Boolean(selectedNodeId || hoveredNodeId)}
            gyroRingsRef={gyroRingsRef}
            graphData={graphData}
            onContextLost={handleWebGLFailure}
            props={{
              width: dimensions.width,
              height: dimensions.height,
              graphData,
              backgroundColor: "rgba(0,0,0,0)",
              rendererConfig: {
                antialias: true,
                alpha: true,
                powerPreference: "high-performance",
              },
              showNavInfo: false,
              nodeThreeObject: buildNodeThreeObject,
              nodeThreeObjectExtend: false,
              nodeLabel: () => "",
              linkCurvature: 0.14,
              linkColor: (link) => {
                const depthOpacity = getLinkDepthOpacity(link);
                if (!activeFocusId) {
                  return multiplyColorAlpha(palette.linkDefault, depthOpacity);
                }
                const linkFocused = isLinkFocused(link);
                return multiplyColorAlpha(
                  linkFocused ? palette.linkActive : palette.linkDimmed,
                  depthOpacity * (linkFocused ? 0.9 : 0.15)
                );
              },
              linkWidth: (link) => {
                if (!activeFocusId) return 0.72;
                return isLinkFocused(link) ? 1.8 : 0.4;
              },
              linkOpacity: 1,
              linkDirectionalParticles: (link) => {
                if (activeFocusId) {
                  return isLinkFocused(link) ? 3 : 0;
                }
                return isVerifiedProofLink(link) ? 2 : 0;
              },
              linkDirectionalParticleWidth: (link) =>
                isLinkFocused(link) ? 2.8 : 2.1,
              linkDirectionalParticleSpeed: () =>
                activeFocusId ? 0.0085 : 0.0045,
              linkDirectionalParticleColor: () => palette.particle,
              cooldownTicks: 80,
              d3VelocityDecay: 0.38,
              onEngineStop: () => {
                if (!hasInitialFitRef.current && graphData.nodes.length > 0) {
                  hasInitialFitRef.current = true;
                  fgRef.current?.zoomToFit(
                    0,
                    Math.round(dimensions.height * 0.14)
                  );
                }
              },
              onNodeHover: (node) => {
                const nextId = node ? String(node.id) : null;
                setHoveredNodeId(nextId);
                onHoverNode?.(node ? nodeById.get(nextId ?? "") ?? node : null);
              },
              onNodeClick: (node) => {
                flyToNode(node);
                onSelectNode(node);
              },
              onBackgroundClick: () => {
                onSelectNode(null);
              },
            }}
          />
        </WebGLErrorBoundary>
      ) : null}
    </div>
  );
}
