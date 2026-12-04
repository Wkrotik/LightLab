import type {
  HeatmapData,
  HitEvent,
  LensInfo,
  Light,
  LitSegment,
  ObjectLighting,
  ProbeReading,
  RenderSettings,
  RGB,
  Scene,
  SceneObject,
  ScreenProfile,
  ScreenSample,
  SimulationSummary,
  TraceResult,
  Vec2,
  WavePattern,
} from './types'
import type { CompiledScene } from './geometry'
import { compileScene } from './geometry'
import { doubleSlitIntensity, singleSlitIntensity, thickLensFocal } from './optics'
import { addRGB, hexToRgb, scaleRGB, wavelengthToRGB } from './spectrum'
import {
  add,
  clamp,
  dist,
  dot,
  fromAngle,
  len,
  lerp,
  mul,
  norm,
  perp,
  pointInPolygon,
  sub,
} from './vec'

const REFERENCE_DISTANCE = 160

export interface IrradianceOptions {
  excludeId?: string
  /** Include finite/directional beams for surface shading. */
  includeBeams?: boolean
  ignoreOcclusion?: boolean
}

export interface IrradianceResult {
  /** Relative irradiance in arbitrary units. */
  total: number
  color: RGB
  nearestLight: number | null
}

const lightRGB = (light: Light): RGB => {
  if (light.kind === 'rgb') {
    const c = hexToRgb(light.color)
    return {
      r: clamp(c.r * light.channels[0], 0, 1),
      g: clamp(c.g * light.channels[1], 0, 1),
      b: clamp(c.b * light.channels[2], 0, 1),
    }
  }
  if (light.colorMode === 'mono') return wavelengthToRGB(light.wavelength)
  return hexToRgb(light.color)
}

const lightPropagation = (light: Light): Vec2 => fromAngle(light.rotation)

/** Distance from a point to the infinite emission line of a beam. */
const lateralDistance = (point: Vec2, light: Light): number => {
  const d = lightPropagation(light)
  const rel = sub(point, light.position)
  return Math.abs(rel.x * d.y - rel.y * d.x)
}

const forwardDistance = (point: Vec2, light: Light): number => {
  const d = lightPropagation(light)
  return dot(sub(point, light.position), d)
}

const rayBlockedFraction = (
  compiled: CompiledScene,
  from: Vec2,
  to: Vec2,
  excludeId?: string,
): number => {
  const delta = sub(to, from)
  const total = len(delta)
  if (total < 1e-3) return 1
  const dir = { x: delta.x / total, y: delta.y / total }
  let transmission = 1
  const byId = new Map<string, SceneObject>()
  for (const o of compiled.objects) byId.set(o.object.id, o.object)
  for (const s of compiled.segments) {
    if (excludeId && s.objectId === excludeId) continue
    const sx = s.b.x - s.a.x
    const sy = s.b.y - s.a.y
    const denom = dir.x * sy - dir.y * sx
    if (Math.abs(denom) < 1e-12) continue
    const ox = s.a.x - from.x
    const oy = s.a.y - from.y
    const t = (ox * sy - oy * sx) / denom
    if (t <= 1e-5 || t >= 1 - 1e-5) continue
    const u = (ox * dir.y - oy * dir.x) / denom
    if (u < -1e-6 || u > 1 + 1e-6) continue
    const obj = byId.get(s.objectId)
    if (!obj) continue
    const role = s.role
    if (role === 'opaque' || role === 'mirror' || role === 'screen') return 0
    if (role === 'dielectric') transmission *= 0.84
    else if (role === 'filter') transmission *= 0.55
    else if (role === 'diffuser') transmission *= 0.32
    else if (role === 'splitter') transmission *= 0.52
    else if (role === 'polarizer') transmission *= 0.9
    if (transmission < 0.01) return 0
  }
  return transmission
}

const pointContribution = (
  light: Light,
  point: Vec2,
  normal: Vec2 | null,
  sample: Vec2,
  intensity: number,
): { E: number; dirToLight: Vec2; distance: number } => {
  const delta = sub(sample, point)
  const distance = Math.max(1e-4, len(delta))
  const dirToLight = { x: delta.x / distance, y: delta.y / distance }
  const cosSurface = normal ? Math.abs(dot(normal, dirToLight)) : 1
  if (cosSurface <= 1e-5) return { E: 0, dirToLight, distance }
  const falloff = Math.pow(REFERENCE_DISTANCE / Math.max(distance, 8), Math.max(0, light.falloff))
  return { E: intensity * falloff * cosSurface, dirToLight, distance }
}

const spotFactor = (light: Light, dirToLight: Vec2): number => {
  const axis = fromAngle(light.rotation)
  const cos = clamp(dot(axis, dirToLight), -1, 1)
  const half = Math.max(0.5, light.beamAngle / 2)
  const angle = (Math.acos(cos) * 180) / Math.PI
  if (angle >= half) return 0
  const edge = Math.min(1, Math.max(0, (half - angle) / Math.max(1, half * 0.18)))
  return 0.2 + 0.8 * edge
}

const contributionOfLight = (
  compiled: CompiledScene,
  light: Light,
  point: Vec2,
  normal: Vec2 | null,
  opts: IrradianceOptions,
): { E: number; nearest: number | null } => {
  if (!light.enabled) return { E: 0, nearest: null }
  let E = 0
  let nearest: number | null = null
  const includeBeams = opts.includeBeams !== false
  const colorScale = 1

  const visibleTo = (target: Vec2, offset = 0.5): number => {
    if (opts.ignoreOcclusion) return 1
    const delta = sub(target, point)
    const l = len(delta)
    if (l < 1e-4) return 1
    const u = { x: delta.x / l, y: delta.y / l }
    const from = add(point, mul(u, offset))
    return rayBlockedFraction(compiled, from, target, opts.excludeId)
  }

  switch (light.kind) {
    case 'point':
    case 'rgb': {
      const c = pointContribution(light, point, normal, light.position, light.intensity)
      if (c.E <= 0) return { E: 0, nearest: null }
      nearest = c.distance
      E += c.E * visibleTo(light.position) * colorScale
      break
    }
    case 'spot': {
      const c = pointContribution(light, point, normal, light.position, light.intensity)
      if (c.E <= 0) return { E: 0, nearest: null }
      nearest = c.distance
      const s = spotFactor(light, c.dirToLight)
      if (s <= 0) return { E: 0, nearest: null }
      E += c.E * s * visibleTo(light.position)
      break
    }
    case 'area': {
      const axis = lightPropagation(light)
      const along = perp(axis)
      const samples = 7
      let acc = 0
      for (let i = 0; i < samples; i++) {
        const t = i / (samples - 1) - 0.5
        const p = add(light.position, mul(along, light.width * t))
        const c = pointContribution(light, point, normal, p, light.intensity / samples)
        if (c.E <= 0) continue
        nearest = nearest === null ? c.distance : Math.min(nearest, c.distance)
        acc += c.E * visibleTo(p)
      }
      E += acc
      break
    }
    case 'directional':
    case 'sun': {
      if (!includeBeams) return { E: 0, nearest: null }
      const propagation = lightPropagation(light)
      const toLight = { x: -propagation.x, y: -propagation.y }
      const cosSurface = normal ? Math.abs(dot(normal, toLight)) : 1
      if (cosSurface <= 1e-5) return { E: 0, nearest: null }
      const target = add(point, mul(toLight, compiled.maxDistance * 0.9))
      const vis = visibleTo(target)
      E += light.intensity * cosSurface * vis
      nearest = Infinity
      break
    }
    case 'parallel': {
      if (!includeBeams) return { E: 0, nearest: null }
      const forward = forwardDistance(point, light)
      const lateral = lateralDistance(point, light)
      if (forward < -0.01 || lateral > light.beamWidth / 2 + 0.01) return { E: 0, nearest: null }
      const propagation = lightPropagation(light)
      const toLight = { x: -propagation.x, y: -propagation.y }
      const cosSurface = normal ? Math.abs(dot(normal, toLight)) : 1
      if (cosSurface <= 1e-5) return { E: 0, nearest: null }
      const target = add(point, mul(toLight, Math.max(1, Math.min(forward, compiled.maxDistance * 0.5))))
      E += light.intensity * cosSurface * visibleTo(target)
      nearest = forward
      break
    }
    case 'laser': {
      if (!includeBeams) return { E: 0, nearest: null }
      const forward = forwardDistance(point, light)
      if (forward < -0.01) return { E: 0, nearest: null }
      const lateral = lateralDistance(point, light)
      const sigma = Math.max(1, light.beamWidth / 2 + 0.8)
      const profile = Math.exp(-(lateral * lateral) / (2 * sigma * sigma))
      if (profile < 0.002) return { E: 0, nearest: null }
      const propagation = lightPropagation(light)
      const toLight = { x: -propagation.x, y: -propagation.y }
      const cosSurface = normal ? Math.abs(dot(normal, toLight)) : 1
      if (cosSurface <= 1e-5) return { E: 0, nearest: null }
      const target = add(point, mul(toLight, Math.max(1, forward)))
      E += light.intensity * profile * cosSurface * visibleTo(target)
      nearest = forward
      break
    }
  }
  return { E, nearest }
}

export function irradianceAt(
  scene: Scene,
  point: Vec2,
  normal: Vec2 | null = null,
  opts: IrradianceOptions = {},
  compiled?: CompiledScene,
): IrradianceResult {
  const c = compiled ?? compileScene(scene)
  let total = 0
  let color: RGB = { r: 0, g: 0, b: 0 }
  let nearest: number | null = null
  for (const light of scene.lights) {
    const r = contributionOfLight(c, light, point, normal, opts)
    if (r.E <= 0) continue
    total += r.E
    color = addRGB(color, scaleRGB(lightRGB(light), r.E))
    if (r.nearest !== null) {
      nearest = nearest === null ? r.nearest : Math.min(nearest, r.nearest)
    }
  }
  return { total, color, nearestLight: nearest }
}

const screenPointAt = (obj: SceneObject, t: number): Vec2 => {
  const local = lerp(
    { x: -obj.width / 2, y: 0 },
    { x: obj.width / 2, y: 0 },
    clamp(t, 0, 1),
  )
  const c = Math.cos((obj.rotation * Math.PI) / 180)
  const s = Math.sin((obj.rotation * Math.PI) / 180)
  return { x: obj.position.x + local.x * c - local.y * s, y: obj.position.y + local.x * s + local.y * c }
}

export const computeScreenProfiles = (
  scene: Scene,
  compiled: CompiledScene,
  trace: TraceResult,
): Record<string, ScreenProfile> => {
  const result: Record<string, ScreenProfile> = {}
  const lightKind = new Map<string, Light['kind']>()
  for (const l of scene.lights) lightKind.set(l.id, l.kind)
  const screens = scene.objects.filter((o) => o.kind === 'screen' && o.visible)
  for (const screen of screens) {
    const count = 180
    const samples: ScreenSample[] = []
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1)
      const point = screenPointAt(screen, t)
      // Analytic illumination for extended / local sources. Beam-like sources
      // are taken from the traced hits so dispersion is preserved.
      const irr = irradianceAt(
        scene,
        point,
        null,
        { excludeId: screen.id, includeBeams: false },
        compiled,
      )
      samples.push({
        t,
        point,
        color: irr.color,
        intensity: irr.total,
      })
    }
    // Splat traced beam hits (laser / parallel / directional / sun) onto the
    // same axis. A small Gaussian kernel models the finite ray density.
    for (const hit of trace.screenHits) {
      if (hit.screenId !== screen.id) continue
      const kind = lightKind.get(scene.lights.find((l) => l.id === scene.lights.find((x) => x.id === l.id)?.id)?.id ?? '')
      void kind
      const hitT = clamp(
        dot(sub(hit.point, screenPointAt(screen, 0)), sub(screenPointAt(screen, 1), screenPointAt(screen, 0))) /
          Math.max(1e-6, screen.width * screen.width),
        0,
        1,
      )
      const center = hitT * (count - 1)
      const sigma = 1.1
      for (let k = Math.max(0, Math.floor(center - 3 * sigma)); k <= Math.min(count - 1, Math.ceil(center + 3 * sigma)); k++) {
        const w = Math.exp(-((k - center) ** 2) / (2 * sigma * sigma))
        samples[k].intensity += hit.intensity * w
        samples[k].color = addRGB(samples[k].color, scaleRGB(hit.color, hit.intensity * w))
      }
    }
    let peak = 0
    let sum = 0
    let weighted = 0
    for (const s of samples) {
      peak = Math.max(peak, s.intensity)
      sum += s.intensity
      weighted += s.intensity * s.t
    }
    let fwhm: number | null = null
    if (peak > 1e-6) {
      let peakIndex = 0
      for (let i = 0; i < samples.length; i++) if (samples[i].intensity > samples[peakIndex].intensity) peakIndex = i
      let left = 0
      for (let i = peakIndex; i >= 0; i--) {
        if (samples[i].intensity < peak / 2) {
          const a = samples[Math.min(samples.length - 1, i)]
          const b = samples[Math.min(samples.length - 1, i + 1)]
          const denom = b.intensity - a.intensity
          left = (a.t + (denom !== 0 ? ((peak / 2 - a.intensity) / denom) * (b.t - a.t) : 0)) * screen.width
          break
        }
      }
      let right = screen.width
      for (let i = peakIndex; i < samples.length; i++) {
        if (samples[i].intensity < peak / 2) {
          const a = samples[Math.max(0, i - 1)]
          const b = samples[i]
          const denom = b.intensity - a.intensity
          right = (a.t + (denom !== 0 ? ((peak / 2 - a.intensity) / denom) * (b.t - a.t) : 0)) * screen.width
          break
        }
      }
      fwhm = Math.max(0, right - left)
    }
    result[screen.id] = {
      screenId: screen.id,
      samples,
      peak,
      fwhm,
      centroid: sum > 1e-9 ? (weighted / sum) * screen.width - screen.width / 2 : 0,
    }
  }
  return result
}

export const computeObjectLighting = (
  scene: Scene,
  compiled: CompiledScene,
): Record<string, ObjectLighting> => {
  const result: Record<string, ObjectLighting> = {}
  for (const co of compiled.objects) {
    const obj = co.object
    if (obj.kind === 'screen') continue
    const segments: LitSegment[] = []
    let budget = 110
    for (const seg of co.segments) {
      if (budget <= 0) break
      if (seg.role === 'screen') continue
      const length = dist(seg.a, seg.b)
      const n = Math.max(2, Math.min(10, Math.ceil(length / 26)))
      for (let i = 0; i < n && budget > 0; i++, budget--) {
        const t = (i + 0.5) / n
        const p = lerp(seg.a, seg.b, t)
        const irr = irradianceAt(
          scene,
          p,
          seg.normal,
          { excludeId: obj.id, includeBeams: true },
          compiled,
        )
        if (irr.total < 0.002) continue
        const half = length / n / 2.05
        const dir = norm(sub(seg.b, seg.a))
        segments.push({
          a: add(p, mul(dir, -half)),
          b: add(p, mul(dir, half)),
          color: scaleRGB(irr.color, 1 / Math.max(0.05, irr.total)),
          intensity: irr.total * (seg.role === 'dielectric' ? 0.6 : 1),
        })
      }
    }
    result[obj.id] = { objectId: obj.id, segments }
  }
  return result
}

const pickWaveLight = (scene: Scene, slit: SceneObject): Light | null => {
  const candidates = scene.lights.filter((l) => l.enabled)
  if (!candidates.length) return null
  return candidates.slice().sort((a, b) => {
    const mono = (l: Light) => (l.colorMode === 'mono' ? 1 : 0)
    const dm = mono(b) - mono(a)
    if (dm !== 0) return dm
    const da = dist(a.position, slit.position)
    const db = dist(b.position, slit.position)
    return da - db
  })[0]
}

const nearestScreen = (scene: Scene, slit: SceneObject): { screen: SceneObject; distance: number } | null => {
  const screens = scene.objects.filter((o) => o.kind === 'screen' && o.visible)
  if (!screens.length) return null
  let best: { screen: SceneObject; distance: number } | null = null
  for (const s of screens) {
    const d = dist(s.position, slit.position)
    if (!best || d < best.distance) best = { screen: s, distance: d }
  }
  return best
}

export const computeWavePatterns = (
  scene: Scene,
  _compiled: CompiledScene,
): Record<string, WavePattern> => {
  const result: Record<string, WavePattern> = {}
  const slits = scene.objects.filter((o) => o.kind === 'slit' && o.visible)
  for (const slit of slits) {
    const target = nearestScreen(scene, slit)
    const light = pickWaveLight(scene, slit)
    if (!light) continue
    const distance = target ? Math.max(10, target.distance) : 500
    const wavelengthNm = light.colorMode === 'mono' ? light.wavelength : 550
    // Scene units are millimetres; lambda is nm -> mm.
    const lambda = wavelengthNm * 1e-6
    const count = Math.max(1, Math.round(slit.slitCount))
    const spacing = Math.max(0.001, slit.slitSpacing)
    const aperture = Math.max(0.001, slit.slitWidth)
    const coherent = light.colorMode === 'mono'
    const spacingFringes = lambda * distance / spacing
    const window = count >= 2
      ? Math.max(spacingFringes * 8, lambda * distance / aperture * 0.35, 0.00002)
      : Math.max((lambda * distance) / aperture * 4, 0.00002)
    const samples: { offset: number; intensity: number }[] = []
    const N = 240
    for (let i = 0; i < N; i++) {
      const offset = (i / (N - 1) - 0.5) * 2 * window
      const theta = Math.atan2(offset, distance)
      const intensity = count >= 2
        ? doubleSlitIntensity(theta, spacing, aperture, lambda)
        : singleSlitIntensity(theta, aperture, lambda)
      samples.push({ offset, intensity })
    }
    result[slit.id] = {
      slitId: slit.id,
      screenId: target?.screen.id ?? null,
      wavelength: wavelengthNm,
      slitWidth: aperture,
      slitSpacing: spacing,
      slitCount: count,
      distance,
      fringeSpacing: spacingFringes,
      firstMinimum: Math.asin(clamp(lambda / aperture, 0, 1)),
      samples,
      coherent,
    }
  }
  return result
}

const computeLensInfo = (
  compiled: CompiledScene,
  trace: TraceResult,
): Record<string, LensInfo> => {
  const out: Record<string, LensInfo> = {}
  for (const co of compiled.objects) {
    if (!co.lens) continue
    const obj = co.object
    const theoretical = thickLensFocal(
      obj.material.ior,
      co.lens.radiusFront,
      co.lens.radiusBack,
      co.lens.thickness,
    )
    // Trace-based estimate: intersect outgoing rays that have passed through
    // the lens. This is a geometric estimate, not a paraxial fit.
    const outgoing: { p: Vec2; d: Vec2 }[] = []
    for (const path of trace.paths) {
      let inside = -1
      for (let i = 0; i < path.points.length; i++) {
        if (pointInPolygon(path.points[i], co.polygons[0] ?? [])) inside = i
      }
      if (inside < 0 || inside >= path.points.length - 1) continue
      const p = path.points[inside]
      const q = path.points[inside + 1]
      const d = norm(sub(q, p))
      if (len(d) > 0.1) outgoing.push({ p, d })
      if (outgoing.length > 40) break
    }
    let measured: number | null = null
    if (outgoing.length >= 2) {
      const hits: number[] = []
      for (let i = 0; i < outgoing.length; i++) {
        for (let j = i + 1; j < outgoing.length; j++) {
          const a = outgoing[i]
          const b = outgoing[j]
          const denom = a.d.x * b.d.y - a.d.y * b.d.x
          if (Math.abs(denom) < 1e-5) continue
          const qp = sub(b.p, a.p)
          const t = (qp.x * b.d.y - qp.y * b.d.x) / denom
          const point = add(a.p, mul(a.d, t))
          if (Math.abs(point.y - obj.position.y) > Math.max(obj.height, obj.width) * 2.5) continue
          const f = Math.abs(dot(sub(point, obj.position), fromAngle(obj.rotation + 90)))
          if (f > 5 && f < 4000) hits.push(f)
        }
      }
      if (hits.length) {
        hits.sort((a, b) => a - b)
        measured = hits[Math.floor(hits.length / 2)]
      }
    }
    out[obj.id] = {
      objectId: obj.id,
      radiusFront: co.lens.radiusFront,
      radiusBack: co.lens.radiusBack,
      centerThickness: co.lens.thickness,
      theoreticalFocal: theoretical,
      measuredFocal: measured,
    }
  }
  return out
}

const computeHeatmap = (
  scene: Scene,
  compiled: CompiledScene,
): HeatmapData => {
  const b = compiled.bounds
  const pad = 60
  const minX = b.minX - pad
  const minY = b.minY - pad
  const maxX = b.maxX + pad
  const maxY = b.maxY + pad
  const cols = 56
  const rows = 36
  const values: number[] = []
  let max = 0
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = minX + ((i + 0.5) / cols) * (maxX - minX)
      const y = minY + ((j + 0.5) / rows) * (maxY - minY)
      const irr = irradianceAt(scene, { x, y }, null, { includeBeams: true }, compiled)
      const v = irr.total
      values.push(v)
      if (v > max) max = v
    }
  }
  return { bounds: { minX, minY, maxX, maxY }, cols, rows, values, max }
}

export function buildSummary(
  scene: Scene,
  trace: TraceResult,
  settings?: RenderSettings,
): SimulationSummary {
  const compiled = compileScene(scene)
  const screenProfiles = computeScreenProfiles(scene, compiled, trace)
  const objectLighting = computeObjectLighting(scene, compiled)
  const eventsByObject: Record<string, HitEvent[]> = {}
  for (const e of trace.events) {
    if (!eventsByObject[e.objectId]) eventsByObject[e.objectId] = []
    if (eventsByObject[e.objectId].length < 220) eventsByObject[e.objectId].push(e)
  }
  const lensInfo = computeLensInfo(compiled, trace)
  const wavePatterns = computeWavePatterns(scene, compiled)
  const probes: ProbeReading[] = []
  for (const p of scene.probes) {
    const irr = irradianceAt(scene, p.position, null, { includeBeams: true }, compiled)
    probes.push({
      id: p.id,
      point: p.position,
      intensity: irr.total,
      color: scaleRGB(irr.color, irr.total > 1e-9 ? 1 / irr.total : 0),
      distanceToNearestLight: irr.nearestLight,
    })
  }
  let activePower = 0
  for (const l of scene.lights) if (l.enabled) activePower += l.intensity
  let screenPower = 0
  for (const p of Object.values(screenProfiles)) {
    const screen = scene.objects.find((o) => o.id === p.screenId)
    if (!screen) continue
    const mean = p.samples.reduce((s, x) => s + x.intensity, 0) / Math.max(1, p.samples.length)
    screenPower += mean * screen.width
  }
  let opticalPathLength = 0
  for (const path of trace.paths) {
    for (let i = 1; i < path.points.length; i++) opticalPathLength += dist(path.points[i - 1], path.points[i]) * path.intensity
  }
  const heatmap = settings?.showHeatmap ? computeHeatmap(scene, compiled) : null
  return {
    traceMs: trace.durationMs,
    rayCount: trace.rayCount,
    segmentCount: trace.segmentCount,
    truncated: trace.truncated,
    fps: 0,
    totalPaths: trace.paths.length,
    screenProfiles,
    objectLighting,
    eventsByObject,
    lensInfo,
    wavePatterns,
    activePower,
    screenPower,
    probes,
    opticalPathLength,
    heatmap,
  }
}
