import type { Camera2D, Vec2 } from '../engine/types'
import type { Bounds } from '../engine/vec'

export interface ViewBox {
  width: number
  height: number
  camera: Camera2D
}

export const toScreen = (p: Vec2, view: ViewBox): Vec2 => ({
  x: (p.x - view.camera.x) * view.camera.zoom + view.width / 2,
  y: view.height / 2 - (p.y - view.camera.y) * view.camera.zoom,
})

export const toWorld = (p: Vec2, view: ViewBox): Vec2 => ({
  x: view.camera.x + (p.x - view.width / 2) / view.camera.zoom,
  y: view.camera.y - (p.y - view.height / 2) / view.camera.zoom,
})

export const worldLength = (length: number, view: ViewBox): number => length * view.camera.zoom

export const screenLength = (length: number, view: ViewBox): number => length / view.camera.zoom

export const boundsToScreen = (
  bounds: Bounds,
  view: ViewBox,
): { x: number; y: number; w: number; h: number } => {
  const a = toScreen({ x: bounds.minX, y: bounds.maxY }, view)
  const b = toScreen({ x: bounds.maxX, y: bounds.minY }, view)
  return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }
}

export const visibleWorld = (view: ViewBox, padPx = 0): Bounds => {
  const left = view.camera.x - (view.width / 2 + padPx) / view.camera.zoom
  const right = view.camera.x + (view.width / 2 + padPx) / view.camera.zoom
  const top = view.camera.y + (view.height / 2 + padPx) / view.camera.zoom
  const bottom = view.camera.y - (view.height / 2 + padPx) / view.camera.zoom
  return { minX: left, minY: bottom, maxX: right, maxY: top }
}
