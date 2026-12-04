import type { Vec2 } from './types'

export const V = (x: number, y: number): Vec2 => ({ x, y })
export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y })
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y })
export const mul = (a: Vec2, s: number): Vec2 => ({ x: a.x * s, y: a.y * s })
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y
export const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x
export const len = (a: Vec2): number => Math.hypot(a.x, a.y)
export const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y)
export const norm = (a: Vec2): Vec2 => {
  const l = Math.hypot(a.x, a.y)
  return l > 1e-12 ? { x: a.x / l, y: a.y / l } : { x: 0, y: 0 }
}
export const neg = (a: Vec2): Vec2 => ({ x: -a.x, y: -a.y })
export const perp = (a: Vec2): Vec2 => ({ x: -a.y, y: a.x })
export const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
})
export const clamp = (v: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, v))
export const lerpN = (a: number, b: number, t: number): number => a + (b - a) * t
export const deg = (rad: number): number => (rad * 180) / Math.PI
export const rad = (degrees: number): number => (degrees * Math.PI) / 180
export const fromAngle = (degrees: number, length = 1): Vec2 => {
  const r = rad(degrees)
  return { x: Math.cos(r) * length, y: Math.sin(r) * length }
}
export const angleOf = (a: Vec2): number => deg(Math.atan2(a.y, a.x))
export const rotate = (a: Vec2, degrees: number): Vec2 => {
  const r = rad(degrees)
  const c = Math.cos(r)
  const s = Math.sin(r)
  return { x: a.x * c - a.y * s, y: a.x * s + a.y * c }
}
export const reflect = (d: Vec2, n: Vec2): Vec2 => {
  const k = 2 * dot(d, n)
  return { x: d.x - k * n.x, y: d.y - k * n.y }
}
export const safeNormalize = norm
export const angleBetween = (a: Vec2, b: Vec2): number => {
  const c = clamp(dot(norm(a), norm(b)), -1, 1)
  return Math.acos(c)
}
export const rotateToWorld = (local: Vec2, origin: Vec2, degrees: number): Vec2 => {
  const r = rotate(local, degrees)
  return { x: r.x + origin.x, y: r.y + origin.y }
}
export const worldToLocal = (world: Vec2, origin: Vec2, degrees: number): Vec2 => {
  const p = sub(world, origin)
  return rotate(p, -degrees)
}

/* Deterministic PRNG so a scene traces identically between frames. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function hashString(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function distToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const ab = sub(b, a)
  const l2 = dot(ab, ab)
  if (l2 < 1e-12) return dist(p, a)
  const t = clamp(dot(sub(p, a), ab) / l2, 0, 1)
  return dist(p, add(a, mul(ab, t)))
}

export function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside
    }
  }
  return inside
}

export function polygonArea(poly: Vec2[]): number {
  let area = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    area += cross(a, b)
  }
  return area / 2
}

export function polygonCentroid(poly: Vec2[]): Vec2 {
  let x = 0
  let y = 0
  let a = 0
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    const f = cross(p, q)
    a += f
    x += (p.x + q.x) * f
    y += (p.y + q.y) * f
  }
  if (Math.abs(a) < 1e-9) {
    return poly.reduce((acc, p) => add(acc, mul(p, 1 / poly.length)), V(0, 0))
  }
  a *= 3
  return V(x / a, y / a)
}

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export function emptyBounds(): Bounds {
  return { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
}

export function growBounds(b: Bounds, p: Vec2): Bounds {
  b.minX = Math.min(b.minX, p.x)
  b.minY = Math.min(b.minY, p.y)
  b.maxX = Math.max(b.maxX, p.x)
  b.maxY = Math.max(b.maxY, p.y)
  return b
}
