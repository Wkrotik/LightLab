import type {
  Light,
  Material,
  MaterialClass,
  ObjectKind,
  Scene,
  SceneObject,
  Vec2,
} from './types'
import type { Bounds } from './vec'
import { V, add, emptyBounds, growBounds, norm, polygonArea, rotate, sub } from './vec'

/* ------------------------------------------------------------------ */
/* Materials                                                           */
/* ------------------------------------------------------------------ */

export const makeMaterial = (overrides: Partial<Material> & { cls: MaterialClass }): Material => ({
  name: 'Custom',
  color: '#9fd8ff',
  ior: 1.52,
  abbe: 64,
  reflectivity: 0.95,
  roughness: 0.02,
  absorption: 0.0008,
  transmission: 0.92,
  ...overrides,
})

export const defaultMaterial = (kind: ObjectKind): Material => {
  switch (kind) {
    case 'mirror-flat':
    case 'mirror-curved':
      return makeMaterial({
        name: 'Silver mirror',
        cls: 'mirror',
        color: '#cfe6ff',
        reflectivity: 0.96,
        roughness: 0.02,
      })
    case 'lens-convex':
    case 'lens-concave':
    case 'glass-block':
    case 'glass-sphere':
    case 'fiber':
      return makeMaterial({
        name: 'BK7 crown glass',
        cls: 'dielectric',
        color: '#a9e6ff',
        ior: 1.5168,
        abbe: 64.17,
        absorption: 0.0004,
        transmission: 0.96,
        reflectivity: 0.04,
      })
    case 'prism':
      return makeMaterial({
        name: 'F2 flint glass',
        cls: 'dielectric',
        color: '#b7d2ff',
        ior: 1.62,
        abbe: 36.37,
        absorption: 0.0007,
        transmission: 0.95,
        reflectivity: 0.04,
      })
    case 'opaque':
    case 'opaque-disc':
      return makeMaterial({
        name: 'Matte alloy',
        cls: 'opaque',
        color: '#6f7d92',
        ior: 1.5,
        reflectivity: 0.08,
        roughness: 0.7,
        absorption: 0.5,
        transmission: 0,
      })
    case 'filter':
      return makeMaterial({
        name: 'Crimson gel',
        cls: 'filter',
        color: '#ff3355',
        transmission: 0.78,
        absorption: 0.02,
      })
    case 'diffuser':
      return makeMaterial({
        name: 'Ground glass diffuser',
        cls: 'diffuser',
        color: '#dfeaff',
        transmission: 0.72,
        roughness: 0.82,
        absorption: 0.001,
      })
    case 'screen':
      return makeMaterial({
        name: 'Matte screen',
        cls: 'screen',
        color: '#eef4ff',
        transmission: 0,
        reflectivity: 0.82,
        roughness: 0.6,
      })
    case 'beam-splitter':
      return makeMaterial({
        name: '50/50 beam splitter',
        cls: 'splitter',
        color: '#b9d7ff',
        reflectivity: 0.5,
        transmission: 0.5,
        absorption: 0.0003,
      })
    case 'polarizer':
      return makeMaterial({
        name: 'Linear polariser',
        cls: 'polarizer',
        color: '#b8c5ff',
        transmission: 0.45,
      })
    case 'aperture':
    case 'slit':
      return makeMaterial({
        name: 'Blackened barrier',
        cls: 'opaque',
        color: '#1c222c',
        transmission: 0,
        reflectivity: 0.02,
        absorption: 8,
      })
    default:
      return makeMaterial({ cls: 'dielectric' })
  }
}

export interface MaterialPreset {
  id: string
  name: string
  subtitle: string
  cls: MaterialClass
  ior: number
  abbe: number
  color: string
  absorption: number
  roughness: number
  reflectivity: number
  transmission: number
}

export const MATERIAL_LIBRARY: MaterialPreset[] = [
  {
    id: 'bk7',
    name: 'BK7 Crown',
    subtitle: 'n 1.517 · V 64.2',
    cls: 'dielectric',
    ior: 1.5168,
    abbe: 64.17,
    color: '#a9e6ff',
    absorption: 0.0004,
    roughness: 0.02,
    reflectivity: 0.04,
    transmission: 0.96,
  },
  {
    id: 'flint',
    name: 'F2 Flint',
    subtitle: 'n 1.620 · V 36.4',
    cls: 'dielectric',
    ior: 1.62,
    abbe: 36.37,
    color: '#b7d2ff',
    absorption: 0.0007,
    roughness: 0.02,
    reflectivity: 0.04,
    transmission: 0.95,
  },
  {
    id: 'heavy-flint',
    name: 'SF11 Flint',
    subtitle: 'n 1.785 · V 25.7',
    cls: 'dielectric',
    ior: 1.7847,
    abbe: 25.68,
    color: '#c8ccff',
    absorption: 0.0015,
    roughness: 0.02,
    reflectivity: 0.05,
    transmission: 0.93,
  },
  {
    id: 'acrylic',
    name: 'Acrylic',
    subtitle: 'n 1.492 · V 57.4',
    cls: 'dielectric',
    ior: 1.4917,
    abbe: 57.4,
    color: '#b8f0ff',
    absorption: 0.001,
    roughness: 0.03,
    reflectivity: 0.04,
    transmission: 0.96,
  },
  {
    id: 'water',
    name: 'Water',
    subtitle: 'n 1.333 · V 55.7',
    cls: 'dielectric',
    ior: 1.333,
    abbe: 55.7,
    color: '#a5d8ff',
    absorption: 0.0018,
    roughness: 0.01,
    reflectivity: 0.02,
    transmission: 0.98,
  },
  {
    id: 'diamond',
    name: 'Diamond',
    subtitle: 'n 2.417 · V 55.3',
    cls: 'dielectric',
    ior: 2.417,
    abbe: 55.3,
    color: '#dffcff',
    absorption: 0.0002,
    roughness: 0.005,
    reflectivity: 0.17,
    transmission: 0.96,
  },
  {
    id: 'silver',
    name: 'Silver',
    subtitle: 'R 96% specular',
    cls: 'mirror',
    ior: 1.5,
    abbe: 60,
    color: '#d5e7ff',
    absorption: 0,
    roughness: 0.02,
    reflectivity: 0.96,
    transmission: 0,
  },
  {
    id: 'gold',
    name: 'Gold',
    subtitle: 'R 91% warm',
    cls: 'mirror',
    ior: 1.5,
    abbe: 60,
    color: '#ffd27a',
    absorption: 0,
    roughness: 0.05,
    reflectivity: 0.91,
    transmission: 0,
  },
  {
    id: 'frosted',
    name: 'Frosted',
    subtitle: 'Scatter · 72% T',
    cls: 'diffuser',
    ior: 1.5,
    abbe: 60,
    color: '#e8efff',
    absorption: 0,
    roughness: 0.85,
    reflectivity: 0.08,
    transmission: 0.72,
  },
  {
    id: 'red-gel',
    name: 'Red gel',
    subtitle: '620–700 nm pass',
    cls: 'filter',
    ior: 1.5,
    abbe: 60,
    color: '#ff3157',
    absorption: 0.02,
    roughness: 0,
    reflectivity: 0.03,
    transmission: 0.8,
  },
  {
    id: 'cyan-gel',
    name: 'Cyan gel',
    subtitle: '470–540 nm pass',
    cls: 'filter',
    ior: 1.5,
    abbe: 60,
    color: '#2ee6ff',
    absorption: 0.02,
    roughness: 0,
    reflectivity: 0.03,
    transmission: 0.8,
  },
  {
    id: 'amber-gel',
    name: 'Amber gel',
    subtitle: '570–620 nm pass',
    cls: 'filter',
    ior: 1.5,
    abbe: 60,
    color: '#ffb02e',
    absorption: 0.02,
    roughness: 0,
    reflectivity: 0.03,
    transmission: 0.8,
  },
]

/* ------------------------------------------------------------------ */
/* ID helpers                                                          */
/* ------------------------------------------------------------------ */

let idCounter = 0
export const uid = (prefix: string): string => {
  idCounter += 1
  const rnd = Math.random().toString(36).slice(2, 8)
  return `${prefix}_${Date.now().toString(36)}_${idCounter}_${rnd}`
}

/* ------------------------------------------------------------------ */
/* Factories                                                           */
/* ------------------------------------------------------------------ */

const DEFAULT_POSITIONS: Record<ObjectKind, Vec2> = {
  'mirror-flat': V(0, 0),
  'mirror-curved': V(0, 0),
  'lens-convex': V(0, 0),
  'lens-concave': V(0, 0),
  prism: V(0, 0),
  'glass-block': V(0, 0),
  'glass-sphere': V(0, 0),
  opaque: V(0, 0),
  'opaque-disc': V(0, 0),
  filter: V(0, 0),
  diffuser: V(0, 0),
  fiber: V(0, 0),
  aperture: V(0, 0),
  slit: V(0, 0),
  'beam-splitter': V(0, 0),
  polarizer: V(0, 0),
  screen: V(0, 0),
}

interface ObjectDefaults {
  name: string
  width: number
  height: number
  radius: number
  thickness: number
  rotation: number
  focalLength?: number
  opening?: number
  slitCount?: number
  slitSpacing?: number
  slitWidth?: number
  depth?: number
}

const OBJECT_DEFAULTS: Record<ObjectKind, ObjectDefaults> = {
  'mirror-flat': { name: 'Plane mirror', width: 180, height: 5, radius: 0, thickness: 5, rotation: 0 },
  'mirror-curved': {
    name: 'Curved mirror',
    width: 180,
    height: 8,
    radius: 420,
    thickness: 6,
    rotation: 0,
  },
  'lens-convex': {
    name: 'Convex lens',
    width: 160,
    height: 0,
    radius: 0,
    thickness: 0,
    rotation: 90,
    focalLength: 220,
    depth: 70,
  },
  'lens-concave': {
    name: 'Concave lens',
    width: 160,
    height: 0,
    radius: 0,
    thickness: 0,
    rotation: 90,
    focalLength: 220,
    depth: 70,
  },
  prism: { name: 'Dispersing prism', width: 180, height: 156, radius: 0, thickness: 0, rotation: 0, depth: 90 },
  'glass-block': { name: 'Glass block', width: 180, height: 130, radius: 0, thickness: 0, rotation: 0, depth: 110 },
  'glass-sphere': { name: 'Glass sphere', width: 140, height: 140, radius: 70, thickness: 0, rotation: 0, depth: 140 },
  opaque: { name: 'Opaque block', width: 110, height: 100, radius: 0, thickness: 0, rotation: 0, depth: 90 },
  'opaque-disc': { name: 'Opaque disc', width: 110, height: 110, radius: 55, thickness: 0, rotation: 0, depth: 100 },
  filter: { name: 'Colour filter', width: 140, height: 8, radius: 0, thickness: 8, rotation: 90, depth: 100 },
  diffuser: { name: 'Diffuser', width: 150, height: 6, radius: 0, thickness: 6, rotation: 90, depth: 100 },
  fiber: { name: 'Optical fibre', width: 12, height: 140, radius: 180, thickness: 0, rotation: 0, depth: 12 },
  aperture: {
    name: 'Aperture',
    width: 200,
    height: 14,
    radius: 0,
    thickness: 14,
    rotation: 90,
    opening: 46,
    depth: 90,
  },
  slit: {
    name: 'Double slit',
    width: 220,
    height: 14,
    radius: 0,
    thickness: 14,
    rotation: 90,
    opening: 0,
    slitCount: 2,
    slitSpacing: 64,
    slitWidth: 16,
    depth: 90,
  },
  'beam-splitter': {
    name: 'Beam splitter',
    width: 150,
    height: 5,
    radius: 0,
    thickness: 5,
    rotation: 45,
    depth: 90,
  },
  polarizer: {
    name: 'Linear polariser',
    width: 160,
    height: 6,
    radius: 0,
    thickness: 6,
    rotation: 90,
    depth: 90,
  },
  screen: { name: 'Detection screen', width: 220, height: 10, radius: 0, thickness: 10, rotation: 90, depth: 140 },
}

export const createObject = (kind: ObjectKind, position = DEFAULT_POSITIONS[kind]): SceneObject => {
  const d = OBJECT_DEFAULTS[kind]
  return {
    id: uid('obj'),
    kind,
    name: d.name,
    position: { ...position },
    z: 0,
    rotation: d.rotation,
    pitch: 0,
    width: d.width,
    height: d.height,
    radius: d.radius,
    thickness: d.thickness,
    focalLength: d.focalLength ?? 220,
    opening: d.opening ?? 40,
    slitCount: d.slitCount ?? 2,
    slitSpacing: d.slitSpacing ?? 60,
    slitWidth: d.slitWidth ?? 14,
    depth: d.depth ?? 80,
    material: defaultMaterial(kind),
    locked: false,
    visible: true,
  }
}

interface LightDefaults {
  name: string
  color: string
  colorMode: 'spectral' | 'mono'
  wavelength: number
  intensity: number
  falloff: number
  beamAngle: number
  beamWidth: number
  width: number
  rotation: number
}

const LIGHT_DEFAULTS: Record<Light['kind'], LightDefaults> = {
  point: {
    name: 'Point source',
    color: '#fff6e8',
    colorMode: 'spectral',
    wavelength: 550,
    intensity: 1.4,
    falloff: 2,
    beamAngle: 360,
    beamWidth: 0,
    width: 0,
    rotation: 0,
  },
  spot: {
    name: 'Spotlight',
    color: '#fff4df',
    colorMode: 'spectral',
    wavelength: 550,
    intensity: 2.2,
    falloff: 2,
    beamAngle: 32,
    beamWidth: 0,
    width: 0,
    rotation: 0,
  },
  area: {
    name: 'Softbox',
    color: '#fff8ee',
    colorMode: 'spectral',
    wavelength: 550,
    intensity: 1.7,
    falloff: 2,
    beamAngle: 180,
    beamWidth: 0,
    width: 150,
    rotation: 0,
  },
  laser: {
    name: 'Laser',
    color: '#2bff88',
    colorMode: 'mono',
    wavelength: 532,
    intensity: 2.6,
    falloff: 0,
    beamAngle: 0,
    beamWidth: 3,
    width: 0,
    rotation: 0,
  },
  parallel: {
    name: 'Parallel beam',
    color: '#f2f7ff',
    colorMode: 'spectral',
    wavelength: 550,
    intensity: 1.6,
    falloff: 0,
    beamAngle: 0,
    beamWidth: 90,
    width: 0,
    rotation: 0,
  },
  directional: {
    name: 'Directional light',
    color: '#eaf2ff',
    colorMode: 'spectral',
    wavelength: 550,
    intensity: 1.15,
    falloff: 0,
    beamAngle: 0,
    beamWidth: 2000,
    width: 0,
    rotation: 0,
  },
  sun: {
    name: 'Sunlight',
    color: '#ffe7c2',
    colorMode: 'spectral',
    wavelength: 550,
    intensity: 2.3,
    falloff: 0,
    beamAngle: 0,
    beamWidth: 2600,
    width: 0,
    rotation: -24,
  },
  rgb: {
    name: 'RGB source',
    color: '#ffffff',
    colorMode: 'spectral',
    wavelength: 550,
    intensity: 1.6,
    falloff: 2,
    beamAngle: 360,
    beamWidth: 0,
    width: 0,
    rotation: 0,
  },
}

export const createLight = (
  kind: Light['kind'],
  position: Vec2 = V(-200, 0),
): Light => {
  const d = LIGHT_DEFAULTS[kind]
  return {
    id: uid('light'),
    kind,
    name: d.name,
    position: { ...position },
    z: 0,
    rotation: d.rotation,
    pitch: 0,
    color: d.color,
    colorMode: d.colorMode,
    wavelength: d.wavelength,
    intensity: d.intensity,
    falloff: d.falloff,
    beamAngle: d.beamAngle,
    beamWidth: d.beamWidth,
    width: d.width,
    polarization: null,
    channels: [1, 0.92, 0.85],
    enabled: true,
  }
}

export const createScene = (name = 'Untitled experiment'): Scene => ({
  id: uid('scene'),
  name,
  lights: [],
  objects: [],
  probes: [],
})

/* ------------------------------------------------------------------ */
/* 2D geometry compilation                                             */
/* ------------------------------------------------------------------ */

export interface SurfaceSegment {
  a: Vec2
  b: Vec2
  normal: Vec2
  closed: boolean
  role: MaterialClass
  objectId: string
  index: number
}

export interface CompiledObject {
  object: SceneObject
  polygons: Vec2[][]
  lines: { points: Vec2[]; role: MaterialClass }[]
  segments: SurfaceSegment[]
  screen: { a: Vec2; b: Vec2; normal: Vec2 } | null
  bounds: Bounds
  center: Vec2
  lens: { radiusFront: number; radiusBack: number; thickness: number; focal: number; radius: number } | null
}

export interface CompiledScene {
  objects: CompiledObject[]
  segments: SurfaceSegment[]
  bounds: Bounds
  maxDistance: number
}

const circle = (cx: number, cy: number, r: number, steps = 64): Vec2[] => {
  const pts: Vec2[] = []
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2
    pts.push(V(cx + Math.cos(a) * r, cy + Math.sin(a) * r))
  }
  return pts
}

const rect = (cx: number, cy: number, w: number, h: number): Vec2[] => [
  V(cx - w / 2, cy - h / 2),
  V(cx + w / 2, cy - h / 2),
  V(cx + w / 2, cy + h / 2),
  V(cx - w / 2, cy + h / 2),
]

const arcPoints = (cx: number, cy: number, r: number, from: number, to: number, steps: number): Vec2[] => {
  const pts: Vec2[] = []
  for (let i = 0; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps
    pts.push(V(cx + Math.cos(a) * r, cy + Math.sin(a) * r))
  }
  return pts
}

interface LocalShape {
  polygons: Vec2[][]
  lines: { points: Vec2[]; role: MaterialClass }[]
  screen?: { a: Vec2; b: Vec2 }
  lens?: { radiusFront: number; radiusBack: number; thickness: number; focal: number }
}

const buildLens = (obj: SceneObject): LocalShape => {
  const n = Math.max(1.05, obj.material.ior)
  const A = Math.max(24, obj.width)
  const half = A / 2
  const concave = obj.kind === 'lens-concave'
  const f = Math.max(20, obj.focalLength)
  let R = (2 * (n - 1) * f) / 1
  R = Math.max(R, half * 1.03)
  const h = R - Math.sqrt(Math.max(0, R * R - half * half))
  const a = Math.asin(Math.min(0.999, half / R))
  const steps = 26
  const top: Vec2[] = []
  let thickness: number

  if (!concave) {
    // Biconvex: two outward caps meeting at a knife edge.
    thickness = 2 * h
    for (let i = 0; i <= steps; i++) {
      const phi = a - (2 * a * i) / steps
      top.push(V(R * Math.sin(phi), h - R + R * Math.cos(phi)))
    }
  } else {
    // Biconcave: thin centre, thick rim.
    const centre = Math.max(3, A * 0.022)
    thickness = centre
    const cy = centre / 2 + R
    for (let i = 0; i <= steps; i++) {
      const phi = a - (2 * a * i) / steps
      top.push(V(R * Math.sin(phi), cy - R * Math.cos(phi)))
    }
  }

  // top runs right edge → left edge over the upper boundary. Mirror it and
  // traverse the lower boundary left → right.
  const bottom = top
    .slice(1, -1)
    .map((p) => V(-p.x, -p.y))
    .reverse()
  const poly = [...top, ...bottom]
  if (polygonArea(poly) < 0) poly.reverse()

  const sign = concave ? -1 : 1
  const radiusFront = sign * R
  const radiusBack = -sign * R
  const invF =
    (n - 1) * (1 / radiusFront - 1 / radiusBack) +
    ((n - 1) * (n - 1) * thickness) / (n * radiusFront * radiusBack)
  const focal = Math.abs(invF) < 1e-12 ? Infinity : 1 / invF

  return {
    polygons: [poly],
    lines: [],
    lens: { radiusFront, radiusBack, thickness, focal },
  }
}

const buildFiber = (obj: SceneObject): LocalShape => {
  const bend = Math.max(obj.width * 1.6, Math.abs(obj.radius))
  const halfW = Math.max(2, obj.width / 2)
  const span = Math.min(340, Math.max(20, obj.height))
  const start = ((90 - span / 2) * Math.PI) / 180
  const end = ((90 + span / 2) * Math.PI) / 180
  const cx = 0
  const cy = -bend
  const steps = 40
  const outer = arcPoints(cx, cy, bend + halfW, start, end, steps)
  const inner = arcPoints(cx, cy, bend - halfW, end, start, steps)
  const poly = [...outer, ...inner]
  if (polygonArea(poly) < 0) poly.reverse()
  return { polygons: [poly], lines: [] }
}

const buildApertureBars = (obj: SceneObject): Vec2[][] => {
  const w = Math.max(20, obj.width)
  const t = Math.max(4, obj.thickness)
  const gap = Math.max(0, Math.min(w - 4, obj.opening))
  if (gap >= w - 2) return []
  const left = (-w / 2 + -gap / 2) / 2
  const leftW = w / 2 - gap / 2
  const rightW = w / 2 - gap / 2
  const right = (w / 2 + gap / 2) / 2
  return [rect(left, 0, leftW, t), rect(right, 0, rightW, t)]
}

const buildSlitBars = (obj: SceneObject): Vec2[][] => {
  const w = Math.max(30, obj.width)
  const t = Math.max(4, obj.thickness)
  const count = Math.max(1, Math.min(4, Math.round(obj.slitCount)))
  const slitW = Math.max(1, Math.min(w / 3, obj.slitWidth))
  const spacing = Math.max(slitW + 2, Math.min(w, obj.slitSpacing))
  const centres: number[] = []
  for (let i = 0; i < count; i++) {
    centres.push((i - (count - 1) / 2) * spacing)
  }
  const gaps = centres.map((c) => [c - slitW / 2, c + slitW / 2] as [number, number])
  gaps.sort((a, b) => a[0] - b[0])
  const bars: Vec2[][] = []
  let cursor = -w / 2
  for (const [g0, g1] of gaps) {
    if (g0 > cursor + 0.5) bars.push(rect((cursor + g0) / 2, 0, g0 - cursor, t))
    cursor = Math.max(cursor, g1)
  }
  if (cursor < w / 2 - 0.5) bars.push(rect((cursor + w / 2) / 2, 0, w / 2 - cursor, t))
  return bars
}

const buildLocalShape = (obj: SceneObject): LocalShape => {
  const role = obj.material.cls
  switch (obj.kind) {
    case 'mirror-flat':
      return { polygons: [], lines: [{ points: [V(-obj.width / 2, 0), V(obj.width / 2, 0)], role: 'mirror' }] }
    case 'mirror-curved': {
      const half = obj.width / 2
      const R = obj.radius
      if (Math.abs(R) < 1e-3) {
        return { polygons: [], lines: [{ points: [V(-half, 0), V(half, 0)], role: 'mirror' }] }
      }
      const steps = 56
      const pts: Vec2[] = []
      for (let i = 0; i <= steps; i++) {
        const x = -half + (obj.width * i) / steps
        const inside = Math.max(0, R * R - x * x)
        const y = R - Math.sign(R) * Math.sqrt(inside)
        pts.push(V(x, y))
      }
      return { polygons: [], lines: [{ points: pts, role: 'mirror' }] }
    }
    case 'lens-convex':
    case 'lens-concave':
      return buildLens(obj)
    case 'prism':
      return {
        polygons: [rect(0, 0, 0, 0).slice(0, 0).concat([
          V(-obj.width / 2, -obj.height / 2),
          V(obj.width / 2, -obj.height / 2),
          V(0, obj.height / 2),
        ])],
        lines: [],
      }
    case 'glass-block':
      return { polygons: [rect(0, 0, obj.width, obj.height)], lines: [] }
    case 'glass-sphere':
      return { polygons: [circle(0, 0, Math.max(8, obj.radius), 64)], lines: [] }
    case 'opaque':
      return { polygons: [rect(0, 0, obj.width, obj.height)], lines: [] }
    case 'opaque-disc':
      return { polygons: [circle(0, 0, Math.max(8, obj.radius), 56)], lines: [] }
    case 'filter':
      return {
        polygons: [],
        lines: [{ points: [V(-obj.width / 2, 0), V(obj.width / 2, 0)], role }],
      }
    case 'diffuser':
      return {
        polygons: [],
        lines: [{ points: [V(-obj.width / 2, 0), V(obj.width / 2, 0)], role }],
      }
    case 'aperture':
      return {
        polygons: buildApertureBars(obj),
        lines: [],
      }
    case 'slit':
      return { polygons: buildSlitBars(obj), lines: [] }
    case 'beam-splitter':
      return {
        polygons: [],
        lines: [{ points: [V(-obj.width / 2, 0), V(obj.width / 2, 0)], role: 'splitter' }],
      }
    case 'polarizer':
      return {
        polygons: [],
        lines: [{ points: [V(-obj.width / 2, 0), V(obj.width / 2, 0)], role: 'polarizer' }],
      }
    case 'fiber':
      return buildFiber(obj)
    case 'screen':
      return {
        polygons: [],
        lines: [],
        screen: { a: V(-obj.width / 2, 0), b: V(obj.width / 2, 0) },
      }
    default:
      return { polygons: [], lines: [] }
  }
}

const toWorld = (p: Vec2, obj: SceneObject): Vec2 =>
  add(rotate(p, obj.rotation), obj.position)

const addPolygonSegments = (
  out: SurfaceSegment[],
  poly: Vec2[],
  role: MaterialClass,
  objectId: string,
): void => {
  let offset = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const l = Math.hypot(dx, dy)
    if (l < 1e-6) continue
    out.push({
      a,
      b,
      normal: V(dy / l, -dx / l),
      closed: true,
      role,
      objectId,
      index: offset++,
    })
  }
}

const addLineSegments = (
  out: SurfaceSegment[],
  points: Vec2[],
  role: MaterialClass,
  objectId: string,
): void => {
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const l = Math.hypot(dx, dy)
    if (l < 1e-6) continue
    out.push({
      a,
      b,
      normal: V(dy / l, -dx / l),
      closed: false,
      role,
      objectId,
      index: i,
    })
  }
}

export const compileObject = (obj: SceneObject): CompiledObject => {
  const shape = buildLocalShape(obj)
  const polygons = shape.polygons.map((poly) => poly.map((p) => toWorld(p, obj)))
  const lines = shape.lines.map((l) => ({
    points: l.points.map((p) => toWorld(p, obj)),
    role: l.role,
  }))
  const segments: SurfaceSegment[] = []
  for (const poly of polygons) addPolygonSegments(segments, poly, obj.material.cls, obj.id)
  for (const line of lines) addLineSegments(segments, line.points, line.role, obj.id)
  let screen: CompiledObject['screen'] = null
  if (shape.screen) {
    const a = toWorld(shape.screen.a, obj)
    const b = toWorld(shape.screen.b, obj)
    const n = norm(V(b.y - a.y, -(b.x - a.x)))
    screen = { a, b, normal: n }
    addLineSegments(segments, [a, b], 'screen', obj.id)
  }
  const bounds = emptyBounds()
  for (const poly of polygons) for (const p of poly) growBounds(bounds, p)
  for (const line of lines) for (const p of line.points) growBounds(bounds, p)
  if (screen) {
    growBounds(bounds, screen.a)
    growBounds(bounds, screen.b)
  }
  if (!Number.isFinite(bounds.minX)) {
    growBounds(bounds, obj.position)
    for (const p of [V(-obj.width / 2, -obj.height / 2), V(obj.width / 2, obj.height / 2)]) {
      growBounds(bounds, toWorld(p, obj))
    }
  }
  return {
    object: obj,
    polygons,
    lines,
    segments,
    screen,
    bounds,
    center: obj.position,
    lens: shape.lens
      ? {
          ...shape.lens,
          radius: Math.abs(shape.lens.radiusFront),
        }
      : null,
  }
}

export const compileScene = (scene: Scene): CompiledScene => {
  const objects = scene.objects.filter((o) => o.visible).map(compileObject)
  const segments: SurfaceSegment[] = []
  for (const obj of objects) segments.push(...obj.segments)
  const bounds = emptyBounds()
  for (const obj of objects) {
    growBounds(bounds, V(obj.bounds.minX, obj.bounds.minY))
    growBounds(bounds, V(obj.bounds.maxX, obj.bounds.maxY))
  }
  for (const light of scene.lights) {
    if (!light.enabled) continue
    growBounds(bounds, light.position)
    if (light.kind === 'area') {
      const half = light.width / 2
      const p = rotate(V(0, half), light.rotation)
      growBounds(bounds, add(light.position, p))
      growBounds(bounds, sub(light.position, p))
    }
  }
  if (!Number.isFinite(bounds.minX)) {
    growBounds(bounds, V(-500, -400))
    growBounds(bounds, V(500, 400))
  }
  const spanX = Math.max(600, bounds.maxX - bounds.minX)
  const spanY = Math.max(500, bounds.maxY - bounds.minY)
  const maxDistance = Math.max(2600, Math.hypot(spanX, spanY) * 2.2)
  return { objects, segments, bounds, maxDistance }
}

export const getObjectBounds = (obj: SceneObject): Bounds => compileObject(obj).bounds

export const lightDirection = (light: Light): Vec2 => {
  if (light.kind === 'sun') return V(Math.cos((light.rotation * Math.PI) / 180), Math.sin((light.rotation * Math.PI) / 180))
  return V(Math.cos((light.rotation * Math.PI) / 180), Math.sin((light.rotation * Math.PI) / 180))
}

export const getMaterialRole = (obj: SceneObject): MaterialClass => obj.material.cls
