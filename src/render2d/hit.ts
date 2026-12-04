import type { CompiledObject, CompiledScene } from '../engine/geometry'
import type { Scene } from '../engine/types'
import { compileScene } from '../engine/geometry'

const cache = new WeakMap<Scene, CompiledScene>()

export const getCompiledScene = (scene: Scene): CompiledScene => {
  const existing = cache.get(scene)
  if (existing) return existing
  const compiled = compileScene(scene)
  cache.set(scene, compiled)
  return compiled
}

export type SelectionType = 'light' | 'object' | 'probe'
export type HandleKind = 'rotate' | 'nw' | 'ne' | 'se' | 'sw' | 'e' | 'n'

export interface SelectionFrame {
  type: SelectionType
  id: string
  x: number
  y: number
  w: number
  h: number
  cx: number
  cy: number
  corners: [Vec2, Vec2, Vec2, Vec2]
  rotate: Vec2
  east: Vec2
  north: Vec2
  resizable: boolean
  rotatable: boolean
}

interface Vec2 {
  x: number
  y: number
}

interface ViewLike {
  width: number
  height: number
  camera: { x: number; y: number; zoom: number }
}

export const findCompiledObject = (
  compiled: CompiledScene,
  id: string | null,
): CompiledObject | undefined => (id ? compiled.objects.find((o) => o.object.id === id) : undefined)

export const selectionFrame = (
  scene: Scene,
  selectedType: SelectionType | null,
  selectedId: string | null,
  view: ViewLike,
  compiled?: CompiledScene,
): SelectionFrame | null => {
  if (!selectedType || !selectedId) return null
  const zoom = view.camera.zoom
  const sx = (x: number) => (x - view.camera.x) * zoom + view.width / 2
  const sy = (y: number) => view.height / 2 - (y - view.camera.y) * zoom
  let cx = 0
  let cy = 0
  let w = 0
  let h = 0
  let resizable = false
  let rotatable = false

  if (selectedType === 'object') {
    const co = findCompiledObject(compiled ?? getCompiledScene(scene), selectedId)
    if (!co) return null
    const pad = 9
    cx = sx(co.bounds.minX)
    cy = sy(co.bounds.maxY)
    w = (co.bounds.maxX - co.bounds.minX) * zoom + pad * 2
    h = (co.bounds.maxY - co.bounds.minY) * zoom + pad * 2
    if (w < 28) {
      cx -= (28 - w) / 2
      w = 28
    }
    if (h < 24) {
      cy -= (24 - h) / 2
      h = 24
    }
    resizable = !co.object.locked
    rotatable = !co.object.locked
  } else if (selectedType === 'light') {
    const light = scene.lights.find((l) => l.id === selectedId)
    if (!light) return null
    cx = sx(light.position.x) - 20
    cy = sy(light.position.y) - 20
    w = 40
    h = 40
    rotatable = true
  } else {
    const probe = scene.probes.find((p) => p.id === selectedId)
    if (!probe) return null
    cx = sx(probe.position.x) - 14
    cy = sy(probe.position.y) - 14
    w = 28
    h = 28
  }

  return {
    type: selectedType,
    id: selectedId,
    x: cx,
    y: cy,
    w,
    h,
    cx: cx + w / 2,
    cy: cy + h / 2,
    corners: [
      { x: cx, y: cy },
      { x: cx + w, y: cy },
      { x: cx + w, y: cy + h },
      { x: cx, y: cy + h },
    ],
    rotate: { x: cx + w / 2, y: cy - 22 },
    east: { x: cx + w, y: cy + h / 2 },
    north: { x: cx + w / 2, y: cy },
    resizable,
    rotatable,
  }
}

const near = (a: Vec2, b: Vec2, radius: number): boolean => Math.hypot(a.x - b.x, a.y - b.y) <= radius

export const hitHandle = (frame: SelectionFrame | null, p: Vec2): HandleKind | null => {
  if (!frame) return null
  if (frame.rotatable && near(p, frame.rotate, 9)) return 'rotate'
  if (!frame.resizable) return null
  if (near(p, frame.corners[0], 8)) return 'nw'
  if (near(p, frame.corners[1], 8)) return 'ne'
  if (near(p, frame.corners[2], 8)) return 'se'
  if (near(p, frame.corners[3], 8)) return 'sw'
  if (near(p, frame.east, 7)) return 'e'
  if (near(p, frame.north, 7)) return 'n'
  return null
}

const distanceToSegment = (p: Vec2, a: Vec2, b: Vec2): number => {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const l2 = dx * dx + dy * dy
  if (l2 === 0) return Math.hypot(p.x - a.x, p.y - a.y)
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

const pointInPolygon = (p: Vec2, polygon: Vec2[]): boolean => {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]
    const b = polygon[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside
    }
  }
  return inside
}

export const pickAt = (
  scene: Scene,
  world: Vec2,
  view: ViewLike,
  compiled?: CompiledScene,
): { type: SelectionType; id: string } | null => {
  const zoom = view.camera.zoom
  const sx = (x: number) => (x - view.camera.x) * zoom + view.width / 2
  const sy = (y: number) => view.height / 2 - (y - view.camera.y) * zoom
  const screenPoint = { x: sx(world.x), y: sy(world.y) }

  for (let i = scene.lights.length - 1; i >= 0; i--) {
    const light = scene.lights[i]
    if (near(screenPoint, { x: sx(light.position.x), y: sy(light.position.y) }, 16)) {
      return { type: 'light', id: light.id }
    }
  }
  for (let i = scene.probes.length - 1; i >= 0; i--) {
    const probe = scene.probes[i]
    if (near(screenPoint, { x: sx(probe.position.x), y: sy(probe.position.y) }, 13)) {
      return { type: 'probe', id: probe.id }
    }
  }

  const cs = compiled ?? getCompiledScene(scene)
  const threshold = 9 / zoom
  for (let i = cs.objects.length - 1; i >= 0; i--) {
    const co = cs.objects[i]
    if (!co.object.visible) continue
    const b = co.bounds
    if (
      world.x < b.minX - threshold ||
      world.x > b.maxX + threshold ||
      world.y < b.minY - threshold ||
      world.y > b.maxY + threshold
    ) {
      continue
    }
    if (co.polygons.some((poly) => poly.length > 2 && pointInPolygon(world, poly))) {
      return { type: 'object', id: co.object.id }
    }
    for (const seg of co.segments) {
      if (distanceToSegment(world, seg.a, seg.b) <= threshold) {
        return { type: 'object', id: co.object.id }
      }
    }
  }
  return null
}
