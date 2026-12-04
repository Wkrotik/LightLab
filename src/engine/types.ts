export interface Vec2 {
  x: number
  y: number
}

export interface RGB {
  r: number
  g: number
  b: number
}

/* ------------------------------------------------------------------ */
/* Light sources                                                       */
/* ------------------------------------------------------------------ */

export type LightKind =
  | 'point'
  | 'spot'
  | 'area'
  | 'laser'
  | 'parallel'
  | 'directional'
  | 'sun'
  | 'rgb'

export type ColorMode = 'spectral' | 'mono'

export interface Light {
  id: string
  kind: LightKind
  name: string
  position: Vec2
  /** Depth offset used by the 3D studio. */
  z: number
  /** Yaw / in-plane aim in degrees. 0 points along +X. */
  rotation: number
  /** Out-of-plane tilt in degrees (3D studio). */
  pitch: number
  color: string
  colorMode: ColorMode
  /** Nanometres, used when colorMode is 'mono'. */
  wavelength: number
  intensity: number
  /** Distance falloff exponent. 2 is the physical inverse-square law. */
  falloff: number
  /** Full cone angle for spot lights, degrees. */
  beamAngle: number
  /** Beam width for lasers and parallel sources, scene units. */
  beamWidth: number
  /** Emitter length for area lights, scene units. */
  width: number
  /** Linear polarization angle in degrees relative to the s-axis, null = unpolarised. */
  polarization: number | null
  /** Independent channel powers for an RGB fixture. */
  channels: [number, number, number]
  enabled: boolean
}

/* ------------------------------------------------------------------ */
/* Materials and objects                                               */
/* ------------------------------------------------------------------ */

export type MaterialClass =
  | 'mirror'
  | 'dielectric'
  | 'opaque'
  | 'filter'
  | 'diffuser'
  | 'screen'
  | 'splitter'
  | 'polarizer'

export interface Material {
  name: string
  cls: MaterialClass
  /** Display / tint colour. */
  color: string
  /** Refractive index at the sodium d line (589.3 nm). */
  ior: number
  /** Abbe number; controls Cauchy dispersion. */
  abbe: number
  /** Specular reflectance for mirrors / splitters (0..1). */
  reflectivity: number
  /** Micro-roughness (0..1). Produces scatter lobes. Approximate. */
  roughness: number
  /** Beer–Lambert absorption coefficient, 1/scene-unit. */
  absorption: number
  /** Diffuse / straight transmission factor (0..1). */
  transmission: number
}

export type ObjectKind =
  | 'mirror-flat'
  | 'mirror-curved'
  | 'lens-convex'
  | 'lens-concave'
  | 'prism'
  | 'glass-block'
  | 'glass-sphere'
  | 'opaque'
  | 'opaque-disc'
  | 'filter'
  | 'diffuser'
  | 'fiber'
  | 'aperture'
  | 'slit'
  | 'beam-splitter'
  | 'polarizer'
  | 'screen'

export interface SceneObject {
  id: string
  kind: ObjectKind
  name: string
  position: Vec2
  z: number
  rotation: number
  pitch: number
  /** Primary extent, scene units. For lenses this is the clear aperture. */
  width: number
  /** Secondary extent (height / arc span / prism height). */
  height: number
  /** Sphere radius / mirror curvature / fibre bend radius. */
  radius: number
  /** Thin-film / plate thickness. */
  thickness: number
  /** Designed focal length for lenses (positive magnitude). */
  focalLength: number
  /** Opening width for apertures. */
  opening: number
  slitCount: number
  slitSpacing: number
  slitWidth: number
  /** Extrusion depth used by the 3D studio. */
  depth: number
  material: Material
  locked: boolean
  visible: boolean
}

export interface Probe {
  id: string
  position: Vec2
  label: string
}

export interface Scene {
  id: string
  name: string
  lights: Light[]
  objects: SceneObject[]
  probes: Probe[]
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

export type QualityLevel = 'draft' | 'balanced' | 'precise' | 'ultra'

export interface RenderSettings {
  quality: QualityLevel
  spectralSamples: number
  maxBounces: number
  exposure: number
  bloom: number
  showGrid: boolean
  showRays: boolean
  showIllumination: boolean
  showHeatmap: boolean
  showWaveOptics: boolean
  showAngles: boolean
  showNormals: boolean
  showLabels: boolean
  showPulses: boolean
  snapToGrid: boolean
  gridStep: number
}

export interface Camera2D {
  x: number
  y: number
  zoom: number
}

export type ToolMode = 'select' | 'distance' | 'probe' | 'angle'

export type AppMode = '2d' | '3d'

/* ------------------------------------------------------------------ */
/* Measurements / tracing                                              */
/* ------------------------------------------------------------------ */

export interface RayPath {
  points: Vec2[]
  color: RGB
  intensity: number
  wavelength: number
  depth: number
  lightId: string
}

export interface HitEvent {
  objectId: string
  objectName: string
  point: Vec2
  normal: Vec2
  incident: Vec2
  reflected?: Vec2
  refracted?: Vec2
  n1: number
  n2: number
  angleIncident: number
  angleReflected?: number
  angleRefracted?: number
  tir: boolean
  wavelength: number
  depth: number
}

export interface ScreenHit {
  screenId: string
  lightId: string
  point: Vec2
  color: RGB
  intensity: number
  wavelength: number
}

export interface ScreenSample {
  /** Position along the screen, -0.5..0.5 (0 = centre). */
  t: number
  /** World position of the sample. */
  point: Vec2
  color: RGB
  /** Relative irradiance, arbitrary units. */
  intensity: number
}

export interface ScreenProfile {
  screenId: string
  samples: ScreenSample[]
  peak: number
  /** Full width at half maximum in scene units, null when not measurable. */
  fwhm: number | null
  /** Centroid position along the screen. */
  centroid: number
}

export interface LitSegment {
  a: Vec2
  b: Vec2
  color: RGB
  intensity: number
}

export interface ObjectLighting {
  objectId: string
  segments: LitSegment[]
}

export interface LensInfo {
  objectId: string
  radiusFront: number
  radiusBack: number
  centerThickness: number
  theoreticalFocal: number
  measuredFocal: number | null
}

export interface TraceResult {
  paths: RayPath[]
  events: HitEvent[]
  screenHits: ScreenHit[]
  rayCount: number
  segmentCount: number
  truncated: boolean
  durationMs: number
}

export interface WavePattern {
  slitId: string
  screenId: string | null
  wavelength: number
  slitWidth: number
  slitSpacing: number
  slitCount: number
  distance: number
  /** Fringe spacing in scene units (true scale). */
  fringeSpacing: number
  /** Angular position of the first minimum, radians. */
  firstMinimum: number
  samples: { offset: number; intensity: number }[]
  /** Data is a far-field, scalar-wave approximation. */
  coherent: boolean
}

export interface HeatmapData {
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
  cols: number
  rows: number
  values: number[]
  max: number
}

export interface ProbeReading {
  id: string
  point: Vec2
  intensity: number
  color: RGB
  distanceToNearestLight: number | null
}

export interface SimulationSummary {
  traceMs: number
  rayCount: number
  segmentCount: number
  truncated: boolean
  fps: number
  totalPaths: number
  screenProfiles: Record<string, ScreenProfile>
  objectLighting: Record<string, ObjectLighting>
  eventsByObject: Record<string, HitEvent[]>
  lensInfo: Record<string, LensInfo>
  wavePatterns: Record<string, WavePattern>
  activePower: number
  screenPower: number
  probes: ProbeReading[]
  opticalPathLength: number
  heatmap: HeatmapData | null
}

export interface SavedProject {
  version: 1
  name: string
  scene: Scene
  settings: RenderSettings
  experimentId: string | null
  savedAt: string
  camera?: Camera2D
}

export interface KeyValue {
  [key: string]: string | number | boolean | null | undefined
}
