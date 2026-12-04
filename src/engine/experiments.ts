import type {
  Camera2D,
  Light,
  Material,
  Probe,
  RenderSettings,
  Scene,
  SceneObject,
  Vec2,
} from './types'
import { createLight, createObject, createScene } from './geometry'
import { V } from './vec'

export interface Equation {
  label: string
  formula: string
  note?: string
}

export interface ExperimentDefinition {
  id: string
  title: string
  category: 'Reflection' | 'Refraction' | 'Dispersion' | 'Lenses' | 'Colour' | 'Wave optics' | 'Photometry' | 'Polarisation'
  subtitle: string
  description: string
  physics: string[]
  equations: Equation[]
  approximation?: string
  build: () => Scene
  settings?: Partial<RenderSettings>
  camera?: Camera2D
}

let probeCounter = 0
const probe = (position: Vec2, label?: string) => {
  probeCounter += 1
  return {
    id: `probe_preset_${Date.now().toString(36)}_${probeCounter}`,
    position,
    label: label ?? `P${probeCounter}`,
  }
}

const light = (kind: Light['kind'], position: Vec2, patch: Partial<Light>): Light => {
  const l = createLight(kind, position)
  return { ...l, ...patch, position: { ...position } }
}

type ObjectPatch = Partial<Omit<SceneObject, 'material'>> & { material?: Partial<Material> }

const object = (kind: SceneObject['kind'], position: Vec2, patch: ObjectPatch): SceneObject => {
  const o = createObject(kind, position)
  return { ...o, ...patch, position: { ...position }, material: { ...o.material, ...(patch.material ?? {}) } }
}

const screen = (position: Vec2, width: number, rotation = 90): SceneObject =>
  object('screen', position, { width, rotation, name: 'Detection screen' })

const withBase = (name: string, lights: Light[], objects: SceneObject[], probes: Probe[] = []): Scene => {
  const scene = createScene(name)
  scene.lights = lights
  scene.objects = objects
  scene.probes = probes
  return scene
}

/* ------------------------------------------------------------------ */
/* Presets                                                             */
/* ------------------------------------------------------------------ */

const reflection: ExperimentDefinition = {
  id: 'reflection',
  title: 'Reflection at a plane mirror',
  category: 'Reflection',
  subtitle: 'Law of reflection · specular surface',
  description:
    'A collimated beam strikes a plane mirror at 45°. The incident and reflected rays remain in the same plane and make equal angles with the surface normal.',
  physics: [
    'For a smooth interface the reflected ray lies in the plane of incidence and θᵢ = θᵣ, measured from the surface normal.',
    'The mirror is modelled as an ideal specular surface with 96% reflectivity. The small loss represents a real silver coating.',
    'A rough mirror would spread the reflected energy into a lobe; the roughness slider controls that divergence.',
  ],
  equations: [
    { label: 'Law of reflection', formula: 'θᵢ = θᵣ', note: 'Angles measured from the surface normal' },
    { label: 'Reflected direction', formula: 'r = i − 2(i·n)n' },
  ],
  approximation:
    'Ray optics. Polarisation-dependent mirror response and surface-plasmon losses are not modelled.',
  camera: { x: 0, y: -20, zoom: 1.05 },
  build: () =>
    withBase(
      'Reflection at a plane mirror',
      [light('laser', V(-340, 80), { rotation: 0, colorMode: 'mono', wavelength: 532, intensity: 3.2, beamWidth: 2.5, color: '#35ff9a' })],
      [
        object('mirror-flat', V(80, 0), {
          width: 340,
          rotation: -45,
          name: 'Plane mirror 96%',
          material: { reflectivity: 0.96, roughness: 0.015 },
        }),
        screen(V(0, -240), 320, 0),
      ],
    ),
}

const refraction: ExperimentDefinition = {
  id: 'refraction',
  title: 'Refraction through glass',
  category: 'Refraction',
  subtitle: 'Snell’s law · lateral displacement',
  description:
    'A mono beam enters a BK7 block at 18° incidence. It bends toward the normal inside the glass and back to its original direction on exit, shifted sideways.',
  physics: [
    'At a dielectric boundary the tangential wavevector is continuous: n₁ sin θ₁ = n₂ sin θ₂.',
    'Entering a denser medium (n₂ > n₁) bends the ray toward the normal; leaving bends it away.',
    'The exit ray is parallel to the incident ray because the two surfaces are parallel. The beam is laterally displaced.',
  ],
  equations: [
    { label: 'Snell’s law', formula: 'n₁ sin θ₁ = n₂ sin θ₂' },
    { label: 'BK7 at 589 nm', formula: 'n ≈ 1.5168', note: 'Abbe number 64.2' },
  ],
  approximation:
    'The glass is dispersion-free for this mono source. Fresnel reflection at the faces is computed but the weak reflected beam is not the focus of the preset.',
  camera: { x: 40, y: 40, zoom: 1.0 },
  build: () =>
    withBase(
      'Refraction through glass',
      [light('laser', V(-380, -80), { rotation: 18, colorMode: 'mono', wavelength: 532, intensity: 2.8, beamWidth: 2.5, color: '#35ffd0' })],
      [
        object('glass-block', V(0, 0), {
          width: 240,
          height: 300,
          name: 'BK7 block',
          material: { ior: 1.5168, abbe: 64.17, absorption: 0.0004, transmission: 0.96 },
        }),
        screen(V(360, 0), 440, 90),
      ],
    ),
}

const dispersion: ExperimentDefinition = {
  id: 'dispersion',
  title: 'White-light prism dispersion',
  category: 'Dispersion',
  subtitle: 'Chromatic refraction · rainbow fan',
  description:
    'A wide white beam passes through an F2 flint prism. Each wavelength has a slightly different refractive index, so the exit angles fan into a spectrum.',
  physics: [
    'The refractive index of glass falls with wavelength in the visible band (normal dispersion). Blue light is slowed and bent more than red light.',
    'The prism has two non-parallel refracting faces, so the angular separation produced at the first face is amplified at the second.',
    'The simulation uses a Cauchy/Abbe model fitted to n_d and V_d, then traces each wavelength independently.',
  ],
  equations: [
    { label: 'Cauchy approximation', formula: 'n(λ) = A + B/λ²' },
    { label: 'Abbe number', formula: 'V_d = (n_d − 1)/(n_F − n_C)' },
    { label: 'Deviation', formula: 'δ = θ₁ + θ₂ − A', note: 'A is the prism apex angle' },
  ],
  approximation:
    'Geometric ray tracing with a Cauchy dispersion fit. Bandwidths and coherence are not modelled; the spectral samples are a visual and photometric approximation.',
  camera: { x: 20, y: -20, zoom: 0.88 },
  settings: { quality: 'precise', spectralSamples: 11, maxBounces: 8, exposure: 1.15 },
  build: () =>
    withBase(
      'White-light prism dispersion',
      [
        light('parallel', V(-430, 0), {
          rotation: 0,
          beamWidth: 150,
          intensity: 2.8,
          color: '#ffffff',
          colorMode: 'spectral',
        }),
      ],
      [
        object('prism', V(40, 0), {
          width: 200,
          height: 173,
          name: 'F2 flint prism',
          material: { ior: 1.62, abbe: 36.37, absorption: 0.0007 },
        }),
        screen(V(430, 0), 520, 90),
      ],
    ),
}

const convexLens: ExperimentDefinition = {
  id: 'convex-lens',
  title: 'Convex lens focusing',
  category: 'Lenses',
  subtitle: 'Real focus · lensmaker’s equation',
  description:
    'A parallel beam is brought to a real focus by a biconvex BK7 lens. The screen sits beyond the focus, where the beam has begun to diverge again.',
  physics: [
    'A converging lens adds curvature to the wavefront. Rays parallel to the optical axis cross at the rear focal point.',
    'The focal length is set by the lensmaker’s equation; the thick-lens correction accounts for the centre thickness.',
    'Spherical aberration makes marginal rays cross slightly closer to the lens than paraxial rays — visible as a finite spot size.',
  ],
  equations: [
    { label: 'Lensmaker (thick)', formula: '1/f = (n−1)(1/R₁ − 1/R₂) + (n−1)²t/(nR₁R₂)' },
    { label: 'Thin symmetric lens', formula: '1/f = 2(n−1)/R' },
  ],
  approximation:
    'Paraxial design formula with exact ray tracing through spherical caps. No diffraction limit or aberration correction.',
  camera: { x: 20, y: 0, zoom: 0.95 },
  settings: { quality: 'precise', spectralSamples: 7, maxBounces: 10 },
  build: () =>
    withBase(
      'Convex lens focusing',
      [light('parallel', V(-430, 0), { rotation: 0, beamWidth: 170, intensity: 2.2, color: '#ffffff' })],
      [
        object('lens-convex', V(0, 0), {
          width: 190,
          focalLength: 220,
          rotation: 90,
          name: 'Biconvex BK7 f≈220',
        }),
        screen(V(265, 0), 170, 90),
      ],
    ),
}

const concaveLens: ExperimentDefinition = {
  id: 'concave-lens',
  title: 'Concave lens divergence',
  category: 'Lenses',
  subtitle: 'Virtual focus · negative power',
  description:
    'A parallel beam is spread by a biconcave lens. The outgoing rays appear to diverge from a virtual focal point on the incoming side.',
  physics: [
    'A diverging lens has negative optical power. Parallel rays leave with a positive divergence angle.',
    'The virtual focus lies on the same side as the incoming light; it cannot be projected onto a screen.',
    'The lensmaker equation gives a negative focal length for the biconcave shape.',
  ],
  equations: [
    { label: 'Power', formula: 'Φ = 1/f', note: 'Negative for a diverging lens' },
    { label: 'Thin lens', formula: '1/f = (n−1)(1/R₁ − 1/R₂)' },
  ],
  approximation:
    'Paraxial focal design with exact spherical-cap ray tracing. Strong negative lenses show noticeable spherical aberration.',
  camera: { x: 20, y: 0, zoom: 0.95 },
  settings: { quality: 'precise', spectralSamples: 7, maxBounces: 8 },
  build: () =>
    withBase(
      'Concave lens divergence',
      [light('parallel', V(-430, 0), { rotation: 0, beamWidth: 150, intensity: 2.2, color: '#ffffff' })],
      [
        object('lens-concave', V(0, 0), {
          width: 190,
          focalLength: 220,
          rotation: 90,
          name: 'Biconcave BK7 f≈−220',
        }),
        screen(V(390, 0), 460, 90),
      ],
    ),
}

const colourMixing: ExperimentDefinition = {
  id: 'colour-mixing',
  title: 'Additive colour mixing',
  category: 'Colour',
  subtitle: 'RGB sources · overlapping beams',
  description:
    'Three coloured spotlights overlap on a matte screen. Where all three meet the screen appears white; pairwise overlaps produce cyan, magenta and yellow.',
  physics: [
    'Coloured light adds linearly in intensity, not like paint pigments. Red + green + blue light produces white.',
    'The screen is a diffuse reflector: it scatters the incident light over a wide range of angles rather than producing a specular image.',
    'The simulation assigns each source a three-channel spectral reconstruction, then combines the channel contributions at the screen.',
  ],
  equations: [
    { label: 'Additive synthesis', formula: 'C = R·r + G·g + B·b' },
    { label: 'Screen irradiance', formula: 'E = Σ Iₖ cos θₖ / dₖ²' },
  ],
  approximation:
    'Display-referred RGB reconstruction, not a full spectral rendering. The overlap colours are additive in the linear light domain.',
  camera: { x: 50, y: 0, zoom: 0.98 },
  settings: { quality: 'precise', spectralSamples: 7, exposure: 1.25 },
  build: () =>
    withBase(
      'Additive colour mixing',
      [
        light('spot', V(-110, 175), {
          rotation: -16,
          beamAngle: 58,
          intensity: 4.2,
          falloff: 1.15,
          color: '#ff2f5e',
          name: 'Red spot',
        }),
        light('spot', V(-110, 0), {
          rotation: 0,
          beamAngle: 58,
          intensity: 4.2,
          falloff: 1.15,
          color: '#2bff88',
          name: 'Green spot',
        }),
        light('spot', V(-110, -175), {
          rotation: 16,
          beamAngle: 58,
          intensity: 4.2,
          falloff: 1.15,
          color: '#3f7dff',
          name: 'Blue spot',
        }),
      ],
      [screen(V(285, 0), 480, 90)],
    ),
}

const laserBounce: ExperimentDefinition = {
  id: 'laser-bounce',
  title: 'Laser bouncing between mirrors',
  category: 'Reflection',
  subtitle: 'Multiple reflections · optical path',
  description:
    'A laser enters a pair of parallel mirrors at 45° and zig-zags between them. Each reflection preserves the angle and adds a measurable optical path length.',
  physics: [
    'Two parallel mirrors form a one-dimensional optical cavity. The transverse position advances by 2h/tanθ per round trip.',
    'Real mirrors absorb a few percent per bounce, so the beam dims after each reflection.',
    'If the mirrors are not perfectly parallel, the bounce pattern walks and can eventually escape the cavity.',
  ],
  equations: [
    { label: 'Reflection', formula: 'θᵢ = θᵣ' },
    { label: 'Round-trip advance', formula: 'Δx = 2h / tan θ', note: 'h is mirror separation' },
  ],
  approximation:
    'Specular 2D ray tracing. Diffraction from mirror edges and waveguiding modes are not modelled.',
  camera: { x: 40, y: 0, zoom: 0.9 },
  build: () =>
    withBase(
      'Laser bouncing between mirrors',
      [light('laser', V(-440, -100), { rotation: 45, colorMode: 'mono', wavelength: 532, intensity: 3.4, beamWidth: 2, color: '#50ff9a' })],
      [
        object('mirror-flat', V(-20, 180), { width: 560, rotation: 0, name: 'Upper mirror' }),
        object('mirror-flat', V(-20, -180), { width: 560, rotation: 0, name: 'Lower mirror' }),
        screen(V(330, 0), 520, 90),
      ],
    ),
}

const totalInternalReflection: ExperimentDefinition = {
  id: 'tir',
  title: 'Total internal reflection',
  category: 'Refraction',
  subtitle: 'Critical angle · light pipe',
  description:
    'A beam enters an F2 prism normal to its left face, strikes the base at 60° and is totally internally reflected. No light escapes through the base.',
  physics: [
    'Light travelling from glass toward air is totally reflected when the incidence angle exceeds the critical angle θc = asin(n₂/n₁).',
    'For F2 flint (n ≈ 1.62) the critical angle is about 38°. The base incidence is 60°, well above it.',
    'The evanescent field penetrates a fraction of a wavelength into the air but carries no net energy away.',
  ],
  equations: [
    { label: 'Critical angle', formula: 'θc = sin⁻¹(n₂/n₁)' },
    { label: 'F2 critical angle', formula: 'θc ≈ 38.1°', note: 'n = 1.62' },
  ],
  approximation:
    'Geometric optics with a full Fresnel calculation. The evanescent wave and Goos–Hänchen shift are not rendered.',
  camera: { x: 40, y: 20, zoom: 0.95 },
  settings: { quality: 'precise', maxBounces: 8 },
  build: () =>
    withBase(
      'Total internal reflection',
      [light('laser', V(-300, 120), { rotation: -30, colorMode: 'mono', wavelength: 532, intensity: 3.0, beamWidth: 2.5, color: '#42ffd0' })],
      [
        object('prism', V(30, 0), {
          width: 200,
          height: 173,
          name: 'F2 flint prism',
          material: { ior: 1.62, abbe: 36.37 },
        }),
        screen(V(390, 0), 440, 90),
      ],
    ),
}

const doubleSlit: ExperimentDefinition = {
  id: 'double-slit',
  title: 'Double-slit interference',
  category: 'Wave optics',
  subtitle: 'Young’s fringes · coherence',
  description:
    'A coherent green beam illuminates two narrow slits. The geometric rays cross the gap, while the wave panel computes the far-field interference pattern on the screen.',
  physics: [
    'Two coherent sources separated by d produce a path difference Δ = d sinθ. Constructive interference occurs when Δ = mλ.',
    'The fringe spacing on a distant screen is Δy = λL/d. The single-slit width a sets a wider diffraction envelope.',
    'The pattern is only visible when the source is coherent enough that the relative phase is stable.',
  ],
  equations: [
    { label: 'Constructive', formula: 'd sin θ = mλ' },
    { label: 'Fringe spacing', formula: 'Δy = λL/d' },
    { label: 'Intensity', formula: 'I = cos²(πd sinθ/λ) · sinc²(πa sinθ/λ)' },
  ],
  approximation:
    'The ray view is geometric; the fringe graph is a scalar Fraunhofer (far-field) approximation. Near-field and partial coherence are not modelled.',
  camera: { x: 40, y: 0, zoom: 0.95 },
  settings: { quality: 'precise', maxBounces: 6, showWaveOptics: true },
  build: () =>
    withBase(
      'Double-slit interference',
      [light('parallel', V(-430, 0), { rotation: 0, beamWidth: 170, intensity: 2.2, colorMode: 'mono', wavelength: 532, color: '#3dffb0' })],
      [
        object('slit', V(0, 0), {
          width: 240,
          slitCount: 2,
          slitSpacing: 64,
          slitWidth: 14,
          rotation: 90,
          name: 'Double slit d=64',
        }),
        screen(V(390, 0), 440, 90),
      ],
    ),
}

const shadows: ExperimentDefinition = {
  id: 'shadows',
  title: 'Shadow formation & penumbra',
  category: 'Photometry',
  subtitle: 'Extended source · umbra and penumbra',
  description:
    'A broad area light illuminates an opaque disc. The screen shows a dark umbra where the source is fully blocked and a soft penumbra where it is partially visible.',
  physics: [
    'A point source casts a sharp shadow. An extended source is partially occluded from many directions, producing a penumbra.',
    'The umbra is the region where no part of the source is visible; the penumbra is where part of it is visible.',
    'Irradiance falls with the inverse square of distance and is integrated over the visible portion of the source.',
  ],
  equations: [
    { label: 'Inverse square', formula: 'E = I / r²' },
    { label: 'Penumbra width', formula: 'w ≈ s·d/L', note: 's source size, L source–occluder distance' },
  ],
  approximation:
    'The area light is sampled at seven points across its width. The screen irradiance is integrated analytically along the screen; diffraction around the disc edge is ignored.',
  camera: { x: 20, y: 0, zoom: 0.95 },
  settings: { quality: 'precise', spectralSamples: 5, exposure: 1.3 },
  build: () =>
    withBase(
      'Shadow formation & penumbra',
      [
        light('area', V(-310, 0), {
          rotation: 0,
          width: 220,
          intensity: 5.2,
          falloff: 1.2,
          color: '#fff4e8',
          name: 'Broad area light',
        }),
      ],
      [
        object('opaque-disc', V(-20, 0), { radius: 82, name: 'Opaque disc' }),
        screen(V(290, 0), 520, 90),
      ],
    ),
}

const inverseSquare: ExperimentDefinition = {
  id: 'inverse-square',
  title: 'Intensity versus distance',
  category: 'Photometry',
  subtitle: 'Inverse-square law · probe array',
  description:
    'A point source illuminates a row of intensity probes. The readings fall as 1/r²; doubling the distance quarters the irradiance.',
  physics: [
    'A point source spreads its power over a sphere of area 4πr². Irradiance on a surface normal to the ray is E = I/r².',
    'The inverse-square law assumes a point source in a non-absorbing medium. An extended source approaches it only in the far field.',
    'A real photometric measurement would weight the spectrum by the luminous efficiency function V(λ); the probes report relative radiometric irradiance.',
  ],
  equations: [
    { label: 'Inverse square', formula: 'E = I/r²' },
    { label: 'Ratio', formula: 'E₂/E₁ = (r₁/r₂)²' },
  ],
  approximation:
    'Relative units. The source has a finite size but is treated as a point for the analytic probe calculation.',
  camera: { x: 100, y: 0, zoom: 0.9 },
  settings: { quality: 'balanced', spectralSamples: 5, exposure: 1.25 },
  build: () =>
    withBase(
      'Intensity versus distance',
      [light('point', V(-230, 0), { intensity: 5.0, falloff: 2, color: '#fff0d8', name: 'Point source 5 W' })],
      [screen(V(490, 0), 520, 90)],
      [probe(V(-30, 0), 'r = 200'), probe(V(70, 0), 'r = 300'), probe(V(170, 0), 'r = 400'), probe(V(270, 0), 'r = 500'), probe(V(370, 0), 'r = 600')],
    ),
}

const fresnel: ExperimentDefinition = {
  id: 'fresnel',
  title: 'Fresnel reflection',
  category: 'Polarisation',
  subtitle: 'Angle-dependent boundary reflectance',
  description:
    'A beam strikes a flint-glass slab at 45°. Part of the energy reflects and part refracts; the split ratio follows the Fresnel equations and changes with incidence angle and polarisation.',
  physics: [
    'The Fresnel equations give separate reflectance curves for s- and p-polarised light. Unpolarised light is their average.',
    'p-polarised reflectance reaches zero at Brewster’s angle θB = atan(n₂/n₁). For n = 1.62, θB ≈ 58.3°.',
    'Energy is conserved at the interface: R + T = 1 (neglecting absorption). The reflected beam is weaker than the refracted beam at 45°.',
  ],
  equations: [
    { label: 'Brewster angle', formula: 'θB = tan⁻¹(n₂/n₁)' },
    { label: 'Fresnel (s)', formula: 'rₛ = (n₁cosθᵢ − n₂cosθₜ)/(n₁cosθᵢ + n₂cosθₜ)' },
    { label: 'Fresnel (p)', formula: 'rₚ = (n₁cosθₜ − n₂cosθᵢ)/(n₁cosθₜ + n₂cosθᵢ)' },
  ],
  approximation:
    'The reflected and transmitted beams are traced as separate paths. Thin-film interference and surface roughness are not included in this preset.',
  camera: { x: 80, y: 0, zoom: 0.78 },
  settings: { quality: 'precise', maxBounces: 6, exposure: 1.6 },
  build: () =>
    withBase(
      'Fresnel reflection',
      [light('laser', V(-300, 230), { rotation: -45, colorMode: 'mono', wavelength: 532, intensity: 4.5, beamWidth: 3, color: '#66ffd8' })],
      [
        object('glass-block', V(40, -20), {
          width: 400,
          height: 140,
          name: 'F2 glass slab',
          material: { ior: 1.62, abbe: 36.37, absorption: 0.0007, transmission: 0.95 },
        }),
        screen(V(160, 335), 300, 0),
        screen(V(408, -335), 300, 0),
      ],
    ),
}

export const EXPERIMENTS: ExperimentDefinition[] = [
  reflection,
  refraction,
  dispersion,
  convexLens,
  concaveLens,
  colourMixing,
  laserBounce,
  totalInternalReflection,
  doubleSlit,
  shadows,
  inverseSquare,
  fresnel,
]

export const getExperiment = (id: string | null): ExperimentDefinition | null =>
  id ? EXPERIMENTS.find((e) => e.id === id) ?? null : null

export const buildExperiment = (id: string): Scene | null => {
  const e = getExperiment(id)
  return e ? e.build() : null
}
