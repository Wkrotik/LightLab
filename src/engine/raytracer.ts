import type {
  HitEvent,
  Light,
  Material,
  RayPath,
  RGB,
  Scene,
  ScreenHit,
  TraceResult,
  Vec2,
} from './types'
import type { CompiledScene, SurfaceSegment } from './geometry'
import { compileScene } from './geometry'
import {
  beerLambert,
  fresnel,
  refractiveIndexAt,
  reflectionDirection,
  refract,
} from './optics'
import { scaleRGB, spectralSamplesForLight, wavelengthToRGB } from './spectrum'
import type { SpectralSample } from './spectrum'
import {
  add,
  clamp,
  dot,
  fromAngle,
  hashString,
  mul,
  mulberry32,
  norm,
  perp,
  V,
} from './vec'

interface QualityProfile {
  pointRays: number
  spotRays: number
  parallelRays: number
  directionalRays: number
  areaAlong: number
  areaRays: number
  maxPaths: number
  segmentBudget: number
}

const QUALITY: Record<string, QualityProfile> = {
  draft: {
    pointRays: 100,
    spotRays: 56,
    parallelRays: 9,
    directionalRays: 17,
    areaAlong: 5,
    areaRays: 7,
    maxPaths: 2400,
    segmentBudget: 16000,
  },
  balanced: {
    pointRays: 190,
    spotRays: 100,
    parallelRays: 17,
    directionalRays: 27,
    areaAlong: 7,
    areaRays: 9,
    maxPaths: 4500,
    segmentBudget: 30000,
  },
  precise: {
    pointRays: 300,
    spotRays: 150,
    parallelRays: 25,
    directionalRays: 37,
    areaAlong: 9,
    areaRays: 13,
    maxPaths: 7200,
    segmentBudget: 52000,
  },
  ultra: {
    pointRays: 440,
    spotRays: 210,
    parallelRays: 35,
    directionalRays: 49,
    areaAlong: 11,
    areaRays: 15,
    maxPaths: 11000,
    segmentBudget: 85000,
  },
}

interface WorkRay {
  origin: Vec2
  dir: Vec2
  color: RGB
  intensity: number
  wavelength: number
  depth: number
  mediumIor: number
  absorption: number
  polarization: number | null
  lightId: string
  points: Vec2[]
  rng: () => number
}

const EPS = 0.00035

export interface TraceOptions {
  quality: 'draft' | 'balanced' | 'precise' | 'ultra'
  spectralSamples: number
  maxBounces: number
}

const mirrorTint = (material: Material): RGB => {
  const r = parseInt(material.color.slice(1, 3), 16) / 255
  const g = parseInt(material.color.slice(3, 5), 16) / 255
  const b = parseInt(material.color.slice(5, 7), 16) / 255
  if (!Number.isFinite(r)) return { r: 1, g: 1, b: 1 }
  const mx = Math.max(r, g, b, 1e-3)
  // Blend toward neutral so coloured mirror presets read as a tint, not a filter.
  return {
    r: 1 * 0.72 + (r / mx) * 0.28,
    g: 1 * 0.72 + (g / mx) * 0.28,
    b: 1 * 0.72 + (b / mx) * 0.28,
  }
}

const filterTransmittance = (material: Material, wavelength: number): number => {
  const fc = {
    r: parseInt(material.color.slice(1, 3), 16) / 255,
    g: parseInt(material.color.slice(3, 5), 16) / 255,
    b: parseInt(material.color.slice(5, 7), 16) / 255,
  }
  const sc = wavelengthToRGB(wavelength)
  const dotp = fc.r * sc.r + fc.g * sc.g + fc.b * sc.b
  const mf = Math.hypot(fc.r, fc.g, fc.b)
  const ms = Math.hypot(sc.r, sc.g, sc.b)
  const sim = mf * ms > 1e-6 ? dotp / (mf * ms) : 0
  const pass = Math.pow(clamp((sim - 0.18) / 0.82, 0, 1), 1.5)
  return material.transmission * (0.025 + 0.975 * pass)
}

const shuffleSpectra = (order: number[], seed: number): number[] => {
  const rng = mulberry32(seed)
  const shuffled = order.slice()
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const swap = shuffled[i]
    shuffled[i] = shuffled[j]
    shuffled[j] = swap
  }
  return shuffled
}

const assignSpectra = (count: number, samples: SpectralSample[], scatter = false, seed = 0): number[] => {
  if (samples.length <= 1 || count <= 0) return new Array(Math.max(0, count)).fill(0)
  const total = samples.reduce((s, x) => s + x.weight, 0)
  if (total <= 0) return new Array(count).fill(0)
  const counts = samples.map((s) => Math.max(0, Math.round((count * s.weight) / total)))
  let sum = counts.reduce((a, b) => a + b, 0)
  if (sum === 0) counts[0] = count
  // trim / pad to exactly count
  let i = count > sum ? 0 : counts.length - 1
  while (sum < count) {
    counts[i % counts.length]++
    sum++
    i++
  }
  while (sum > count) {
    if (counts[i] > 0) {
      counts[i]--
      sum--
    }
    i--
    if (i < 0) i = counts.length - 1
  }
  const order: number[] = []
  let remaining = counts.reduce((a, b) => a + b, 0)
  while (remaining > 0) {
    for (let s = 0; s < samples.length; s++) {
      if (counts[s] > 0) {
        order.push(s)
        counts[s]--
        remaining--
      }
    }
  }
  return scatter ? shuffleSpectra(order, seed) : order
}

const intersectSegment = (
  origin: Vec2,
  dir: Vec2,
  seg: SurfaceSegment,
): { t: number; u: number } | null => {
  const rx = dir.x
  const ry = dir.y
  const sx = seg.b.x - seg.a.x
  const sy = seg.b.y - seg.a.y
  const denom = rx * sy - ry * sx
  if (Math.abs(denom) < 1e-12) return null
  const ox = seg.a.x - origin.x
  const oy = seg.a.y - origin.y
  const t = (ox * sy - oy * sx) / denom
  if (t <= EPS) return null
  const u = (ox * ry - oy * rx) / denom
  if (u < -1e-7 || u > 1 + 1e-7) return null
  return { t, u }
}

const hitDistance = (
  compiled: CompiledScene,
  origin: Vec2,
  dir: Vec2,
): { seg: SurfaceSegment; t: number; point: Vec2; u: number } | null => {
  let bestT = Infinity
  let best: SurfaceSegment | null = null
  let bestU = 0
  const segments = compiled.segments
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i]
    const hit = intersectSegment(origin, dir, s)
    if (hit && hit.t < bestT) {
      bestT = hit.t
      best = s
      bestU = hit.u
    }
  }
  if (!best) return null
  return {
    seg: best,
    t: bestT,
    point: V(origin.x + dir.x * bestT, origin.y + dir.y * bestT),
    u: bestU,
  }
}

const jitter = (dir: Vec2, amountDeg: number, rng: () => number): Vec2 => {
  if (amountDeg <= 0) return dir
  const theta = Math.atan2(dir.y, dir.x)
  const delta = ((rng() - 0.5) * amountDeg * Math.PI) / 180
  return V(Math.cos(theta + delta), Math.sin(theta + delta))
}

const pushEvent = (
  events: HitEvent[],
  seg: SurfaceSegment,
  objName: string,
  point: Vec2,
  normal: Vec2,
  incident: Vec2,
  n1: number,
  n2: number,
  wavelength: number,
  depth: number,
  reflected?: Vec2,
  refracted?: Vec2,
  tir = false,
): void => {
  if (events.length > 6000) return
  const cosI = clamp(Math.abs(dot(incident, normal)), 0, 1)
  const angleIncident = (Math.acos(cosI) * 180) / Math.PI
  events.push({
    objectId: seg.objectId,
    objectName: objName,
    point,
    normal,
    incident,
    reflected,
    refracted,
    n1,
    n2,
    angleIncident,
    angleReflected: reflected
      ? (Math.acos(clamp(Math.abs(dot(reflected, normal)), 0, 1)) * 180) / Math.PI
      : undefined,
    angleRefracted: refracted
      ? (Math.acos(clamp(Math.abs(dot(refracted, normal)), 0, 1)) * 180) / Math.PI
      : undefined,
    tir,
    wavelength,
    depth,
  })
}

const emitFromLight = (
  light: Light,
  scene: CompiledScene,
  opts: TraceOptions,
  profile: QualityProfile,
): WorkRay[] => {
  const samples = spectralSamplesForLight(light, opts.spectralSamples)
  const rays: WorkRay[] = []
  const seed = hashString(light.id)
  const push = (
    origin: Vec2,
    dir: Vec2,
    sample: SpectralSample,
    intensityScale: number,
    index: number,
  ) => {
    const d = norm(dir)
    if (Math.hypot(d.x, d.y) < 1e-9) return
    const rng = mulberry32(seed + index * 7919)
    rays.push({
      origin,
      dir: d,
      color: sample.color,
      intensity: Math.max(0.005, light.intensity * sample.weight * intensityScale),
      wavelength: sample.wavelength,
      depth: 0,
      mediumIor: 1,
      absorption: 0,
      polarization: light.polarization,
      lightId: light.id,
      points: [origin],
      rng,
    })
  }

  const assign = (count: number, scatter = false) => assignSpectra(count, samples, scatter, seed ^ 0x9e3779b9)
  const baseDir = fromAngle(light.rotation)

  switch (light.kind) {
    case 'point':
    case 'rgb': {
      const count = Math.min(1400, Math.max(24, profile.pointRays))
      const order = assign(count, true)
      const visual = clamp(180 / count, 0.5, 2.4)
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * 360 + (light.kind === 'rgb' ? 0.7 : 0)
        const sample = samples[order[i]] ?? samples[0]
        push(light.position, fromAngle(angle), sample, visual, i)
      }
      break
    }
    case 'spot': {
      const count = Math.max(24, profile.spotRays)
      const order = assign(count)
      const visual = clamp(140 / count, 0.6, 2.2)
      for (let i = 0; i < count; i++) {
        const t = count === 1 ? 0.5 : i / (count - 1)
        const angle = light.rotation - light.beamAngle / 2 + t * light.beamAngle
        const edge = Math.cos((t - 0.5) * Math.PI)
        const sample = samples[order[i]] ?? samples[0]
        push(light.position, fromAngle(angle), sample, visual * (0.35 + 0.65 * edge), i)
      }
      break
    }
    case 'area': {
      const positions = Math.max(2, profile.areaAlong)
      const angles = Math.max(3, profile.areaRays)
      const total = positions * angles
      const order = assign(total)
      const normal = baseDir
      const along = perp(normal)
      const visual = clamp(70 / Math.sqrt(total), 0.5, 2.2)
      let idx = 0
      for (let p = 0; p < positions; p++) {
        const t = positions === 1 ? 0 : p / (positions - 1) - 0.5
        const origin = add(light.position, mul(along, light.width * t))
        for (let a = 0; a < angles; a++) {
          const at = angles === 1 ? 0.5 : a / (angles - 1)
          const angle = light.rotation - 90 + at * 180
          const d = fromAngle(angle)
          const cos = Math.max(0, dot(d, normal))
          const sample = samples[order[idx] ?? 0]
          push(origin, d, sample, visual * (0.16 + 0.84 * cos), idx)
          idx++
        }
      }
      break
    }
    case 'laser': {
      const widthCount = opts.quality === 'draft' ? 1 : opts.quality === 'balanced' ? 3 : 5
      const order = assign(widthCount)
      const visual = 1.05
      for (let i = 0; i < widthCount; i++) {
        const offset = widthCount === 1 ? 0 : (i / (widthCount - 1) - 0.5) * light.beamWidth
        const origin = add(light.position, mul(perp(baseDir), offset))
        push(origin, baseDir, samples[order[i] ?? 0], visual, i * 3)
      }
      break
    }
    case 'parallel':
    case 'directional':
    case 'sun': {
      const kindCount =
        light.kind === 'parallel'
          ? profile.parallelRays
          : light.kind === 'directional'
            ? profile.directionalRays
            : Math.max(13, profile.directionalRays - 4)
      const count = Math.max(5, kindCount)
      const order = assign(count)
      const visual = light.kind === 'parallel' ? clamp(16 / count, 0.35, 1.8) : clamp(20 / count, 0.3, 1.6)
      if (light.kind === 'parallel') {
        const w = Math.max(1, light.beamWidth)
        for (let i = 0; i < count; i++) {
          const t = count === 1 ? 0 : i / (count - 1) - 0.5
          const origin = add(light.position, mul(perp(baseDir), w * t))
          push(origin, baseDir, samples[order[i] ?? 0], visual, i * 2)
        }
      } else {
        const b = scene.bounds
        const cx = (b.minX + b.maxX) / 2
        const cy = (b.minY + b.maxY) / 2
        const span = Math.max(b.maxX - b.minX, b.maxY - b.minY) * 1.3 + 200
        const startCenter = V(cx - baseDir.x * scene.maxDistance * 0.5, cy - baseDir.y * scene.maxDistance * 0.5)
        const spread = light.kind === 'sun' ? 0.53 : 0
        for (let i = 0; i < count; i++) {
          const t = count === 1 ? 0 : i / (count - 1) - 0.5
          const origin = add(startCenter, mul(perp(baseDir), span * t))
          const dir = spread > 0 ? fromAngle(light.rotation + (i % 2 === 0 ? -1 : 1) * spread * 0.35) : baseDir
          push(origin, dir, samples[order[i] ?? 0], visual * 1.4, i * 2 + 1)
        }
      }
      break
    }
  }
  return rays
}

export function traceScene(
  scene: Scene,
  opts: TraceOptions,
  precompiled?: CompiledScene,
): TraceResult {
  const started = performance.now()
  const compiled = precompiled ?? compileScene(scene)
  const profile = QUALITY[opts.quality] ?? QUALITY.balanced
  const paths: RayPath[] = []
  const events: HitEvent[] = []
  const screenHits: ScreenHit[] = []
  let segmentCount = 0
  let truncated = false
  let rayCount = 0

  const queue: WorkRay[] = []
  for (const light of scene.lights) {
    if (!light.enabled) continue
    queue.push(...emitFromLight(light, compiled, opts, profile))
  }
  rayCount = queue.length

  const objName = new Map<string, string>()
  for (const obj of scene.objects) objName.set(obj.id, obj.name)

  let head = 0
  while (head < queue.length) {
    if (paths.length >= profile.maxPaths || segmentCount >= profile.segmentBudget) {
      truncated = true
      break
    }
    const ray = queue[head++]
    rayCount++
    let { origin, dir, intensity, mediumIor, absorption, polarization, points } = ray
    let bounced = ray.depth
    let terminated = false

    while (!terminated) {
      if (intensity < 0.0035 || bounced > opts.maxBounces) {
        terminated = true
        break
      }
      if (paths.length >= profile.maxPaths || segmentCount >= profile.segmentBudget) {
        truncated = true
        terminated = true
        break
      }
      segmentCount++
      const hit = hitDistance(compiled, origin, dir)
      if (!hit) {
        const end = add(origin, mul(dir, compiled.maxDistance))
        if (points.length === 1) points.push(end)
        else points.push(end)
        paths.push({
          points,
          color: ray.color,
          intensity: Math.max(0.004, intensity),
          wavelength: ray.wavelength,
          depth: bounced,
          lightId: ray.lightId,
        })
        break
      }

      const hitPoint = hit.point
      if (Math.hypot(hitPoint.x - points[points.length - 1].x, hitPoint.y - points[points.length - 1].y) > 1e-5) {
        points.push(hitPoint)
      }
      const travel = Math.max(0, hit.t)
      intensity *= beerLambert(absorption, travel)

      const seg = hit.seg
      const role = seg.role
      const obj = compiled.objectById.get(seg.objectId)

      // Outward normal is defined for closed polygons. For open two-sided
      // surfaces the sign is immaterial to reflection.
      const outward = seg.normal
      const entering = dot(dir, outward) < 0
      const normalForMath = entering ? outward : V(-outward.x, -outward.y)
      const cosI = clamp(-dot(dir, normalForMath), 0, 1)

      if (role === 'screen') {
        screenHits.push({
          screenId: seg.objectId,
          lightId: ray.lightId,
          point: hitPoint,
          color: ray.color,
          intensity: Math.max(0.002, intensity),
          wavelength: ray.wavelength,
        })
        paths.push({
          points,
          color: ray.color,
          intensity: Math.max(0.004, intensity),
          wavelength: ray.wavelength,
          depth: bounced,
          lightId: ray.lightId,
        })
        terminated = true
        break
      }

      if (role === 'opaque') {
        paths.push({
          points,
          color: ray.color,
          intensity: Math.max(0.004, intensity),
          wavelength: ray.wavelength,
          depth: bounced,
          lightId: ray.lightId,
        })
        terminated = true
        break
      }

      if (role === 'mirror' && obj) {
        const reflected = reflectionDirection(dir, normalForMath)
        pushEvent(
          events,
          seg,
          obj.name,
          hitPoint,
          normalForMath,
          dir,
          0,
          0,
          ray.wavelength,
          bounced,
          reflected,
        )
        const rough = obj.material.roughness
        const outDir = norm(jitter(reflected, rough * 26, ray.rng))
        const tint = mirrorTint(obj.material)
        ray.color = scaleRGB(ray.color, tint.r * 0.34 + tint.g * 0.33 + tint.b * 0.33)
        intensity *= clamp(obj.material.reflectivity, 0, 1)
        dir = outDir
        origin = add(hitPoint, mul(dir, EPS))
        bounced++
        continue
      }

      if (role === 'filter' && obj) {
        const transmit = filterTransmittance(obj.material, ray.wavelength)
        intensity *= transmit
        origin = add(hitPoint, mul(dir, EPS))
        continue
      }

      if (role === 'polarizer' && obj) {
        const axis = obj.rotation
        let transmit = 0.5
        if (polarization !== null) {
          const d = ((polarization - axis) * Math.PI) / 180
          transmit = Math.cos(d) * Math.cos(d)
        }
        intensity *= transmit * Math.max(0.05, obj.material.transmission / 0.45)
        polarization = axis
        origin = add(hitPoint, mul(dir, EPS))
        continue
      }

      if (role === 'diffuser' && obj) {
        const spread = 18 + obj.material.roughness * 150
        const outAngle = Math.atan2(dir.y, dir.x) + ((ray.rng() - 0.5) * spread * Math.PI) / 180
        intensity *= clamp(obj.material.transmission, 0, 1) * 0.92
        dir = V(Math.cos(outAngle), Math.sin(outAngle))
        origin = add(hitPoint, mul(dir, EPS))
        bounced++
        continue
      }

      if (role === 'splitter' && obj) {
        // Thin plate: split without lateral displacement.
        const R = clamp(obj.material.reflectivity, 0, 1)
        const T = clamp(1 - R, 0, 1)
        const reflected = reflectionDirection(dir, normalForMath)
        const tint = mirrorTint(obj.material)
        if (points.length >= 2) {
          paths.push({
            points,
            color: ray.color,
            intensity: Math.max(0.004, intensity),
            wavelength: ray.wavelength,
            depth: bounced,
            lightId: ray.lightId,
          })
        }
        const child: WorkRay = {
          ...ray,
          origin: add(hitPoint, mul(dir, EPS)),
          dir,
          intensity: intensity * T,
          points: [hitPoint],
          depth: bounced + 1,
          color: scaleRGB(ray.color, 0.8 + tint.r * 0.2),
        }
        queue.push(child)
        intensity *= R
        ray.color = scaleRGB(ray.color, tint.r * 0.4 + tint.g * 0.3 + tint.b * 0.3)
        dir = norm(jitter(reflected, obj.material.roughness * 8, ray.rng))
        origin = add(hitPoint, mul(dir, EPS))
        points = [hitPoint]
        bounced++
        pushEvent(
          events,
          seg,
          obj.name,
          hitPoint,
          normalForMath,
          ray.dir,
          0,
          0,
          ray.wavelength,
          bounced,
          reflected,
        )
        continue
      }

      if (role === 'dielectric' && obj) {
        const nMat = refractiveIndexAt(obj.material.ior, obj.material.abbe, ray.wavelength)
        const n1 = entering ? mediumIor : nMat
        const n2 = entering ? nMat : 1
        const eta = n1 / n2
        const fr = fresnel(n1, n2, cosI, polarization)
        const refr = fr.tir ? null : refract(dir, normalForMath, eta)
        const reflected = reflectionDirection(dir, normalForMath)
        pushEvent(
          events,
          seg,
          obj.name,
          hitPoint,
          normalForMath,
          dir,
          n1,
          n2,
          ray.wavelength,
          bounced,
          reflected,
          refr ?? undefined,
          fr.tir,
        )

        if (!refr || fr.tir) {
          // Total internal reflection: no energy leaves the interface.
          dir = norm(jitter(reflected, obj.material.roughness * 14, ray.rng))
          origin = add(hitPoint, mul(dir, EPS))
          intensity *= clamp(1 - obj.material.absorption * 0.001, 0, 1)
          bounced++
          continue
        }

        const R = fr.reflectance
        const transmitted = intensity * clamp(1 - R, 0, 1)
        // Record the incoming branch at full energy exactly once.
        if (points.length >= 2) {
          paths.push({
            points,
            color: ray.color,
            intensity: Math.max(0.004, intensity),
            wavelength: ray.wavelength,
            depth: bounced,
            lightId: ray.lightId,
          })
        }
        const childDir = norm(jitter(refr, obj.material.roughness * 10, ray.rng))
        queue.push({
          origin: add(hitPoint, mul(childDir, EPS)),
          dir: childDir,
          color: ray.color,
          intensity: transmitted,
          wavelength: ray.wavelength,
          depth: bounced + 1,
          mediumIor: entering ? nMat : 1,
          absorption: entering ? obj.material.absorption : 0,
          polarization,
          lightId: ray.lightId,
          points: [hitPoint],
          rng: ray.rng,
        })
        // The reflected branch continues this chain.
        dir = norm(jitter(reflected, obj.material.roughness * 18, ray.rng))
        intensity *= R
        if (intensity < 0.004) {
          terminated = true
          break
        }
        origin = add(hitPoint, mul(dir, EPS))
        points = [hitPoint]
        bounced++
        continue
      }

      // Unknown role: stop.
      terminated = true
    }
  }

  return {
    paths,
    events,
    screenHits,
    rayCount,
    segmentCount,
    truncated,
    durationMs: performance.now() - started,
  }
}
