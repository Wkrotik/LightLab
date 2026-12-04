import type {
  Camera2D,
  HeatmapData,
  Light,
  RenderSettings,
  Scene,
  SimulationSummary,
  TraceResult,
  Vec2,
  WavePattern,
} from '../engine/types'
import type { CompiledObject, CompiledScene } from '../engine/geometry'
import { boundsToScreen, toScreen } from './viewport'
import { getCompiledScene, selectionFrame } from './hit'
import type { SelectionType } from './hit'
import { add, angleOf, clamp, dist, fromAngle, mul, norm, rotate, sub } from '../engine/vec'
import { hexToRgb, mixRGB, rgbToCss, sourceRGB, wavelengthToRGB } from '../engine/spectrum'

const FONT_MONO = '"JetBrains Mono", monospace'

const font = (px: number, weight: 400 | 500 | 600 = 400): string => `${weight} ${px}px ${FONT_MONO}`

export interface CanvasOverlay {
  cursor: Vec2 | null
  hover: { type: SelectionType; id: string } | null
  distance: { a: Vec2; b: Vec2 | null } | null
  angle: { points: Vec2[] } | null
}

export interface SceneRenderInput {
  ctx: CanvasRenderingContext2D
  dpr: number
  width: number
  height: number
  camera: Camera2D
  scene: Scene
  settings: RenderSettings
  trace: TraceResult | null
  summary: SimulationSummary | null
  selectedType: SelectionType | null
  selectedId: string | null
  overlay: CanvasOverlay
  time: number
}

interface RenderContext extends SceneRenderInput {
  view: { width: number; height: number; camera: Camera2D }
  compiled: CompiledScene
  sx: (x: number) => number
  sy: (y: number) => number
}

const rgba = (c: { r: number; g: number; b: number }, a: number): string => rgbToCss(c, a)

const colorOf = (hex: string) => {
  try {
    return hexToRgb(hex)
  } catch {
    return { r: 0.6, g: 0.8, b: 1 }
  }
}

const lightColor = (light: Light) => {
  if (light.colorMode === 'mono' && light.kind !== 'rgb') return wavelengthToRGB(light.wavelength)
  return sourceRGB(light)
}

const roundedPath = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) => {
  const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

const drawPill = (
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: {
    color?: string
    border?: string
    bg?: string
    size?: number
    align?: 'left' | 'center' | 'right'
    weight?: 400 | 500
    maxWidth?: number
  } = {},
): { x: number; y: number; w: number; h: number } => {
  const size = options.size ?? 8
  ctx.save()
  ctx.font = font(size, options.weight ?? 500)
  let label = text
  const maxWidth = options.maxWidth ?? 280
  if (ctx.measureText(label).width > maxWidth) {
    while (label.length > 4 && ctx.measureText(`${label}…`).width > maxWidth) label = label.slice(0, -1)
    label = `${label}…`
  }
  const tw = ctx.measureText(label).width
  const padX = 5
  const h = size + 8
  let px = x
  if (options.align === 'center') px = x - (tw + padX * 2) / 2
  if (options.align === 'right') px = x - (tw + padX * 2)
  ctx.fillStyle = options.bg ?? 'rgba(5, 10, 18, 0.72)'
  roundedPath(ctx, px, y - h / 2, tw + padX * 2, h, 3)
  ctx.fill()
  if (options.border) {
    ctx.strokeStyle = options.border
    ctx.lineWidth = 1
    ctx.stroke()
  }
  ctx.fillStyle = options.color ?? '#9db0c9'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, px + padX, y + 0.5)
  ctx.restore()
  return { x: px, y: y - h / 2, w: tw + padX * 2, h }
}

const formatValue = (v: number, digits = 1): string => {
  if (!Number.isFinite(v)) return '—'
  if (v === 0) return '0'
  if (Math.abs(v) >= 1000 || Math.abs(v) < 0.01) return v.toExponential(2)
  return v.toFixed(digits)
}

const drawArrow = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dx: number,
  dy: number,
  size = 5,
) => {
  const length = Math.hypot(dx, dy)
  if (length < 0.001) return
  const ux = dx / length
  const uy = dy / length
  const a = 0.55
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x - ux * size - uy * size * a, y - uy * size + ux * size * a)
  ctx.lineTo(x - ux * size + uy * size * a, y - uy * size - ux * size * a)
  ctx.closePath()
  ctx.fill()
}

/* ------------------------------------------------------------------ */
/* Background, grid and bench                                         */
/* ------------------------------------------------------------------ */

const drawBackground = (ctx: CanvasRenderingContext2D, width: number, height: number) => {
  const base = ctx.createLinearGradient(0, 0, 0, height)
  base.addColorStop(0, '#101316')
  base.addColorStop(0.6, '#0d1012')
  base.addColorStop(1, '#0a0c0e')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, width, height)

  const vignette = ctx.createRadialGradient(width * 0.5, height * 0.46, height * 0.26, width * 0.5, height * 0.46, Math.max(width, height) * 0.82)
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)')
  vignette.addColorStop(0.75, 'rgba(0, 0, 0, 0.08)')
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.3)')
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, width, height)
}

const drawGrid = (ctx: CanvasRenderingContext2D, rc: RenderContext) => {
  const { width, height, camera, settings } = rc
  if (!settings.showGrid) return
  const zoom = camera.zoom
  const left = camera.x - width / (2 * zoom)
  const right = camera.x + width / (2 * zoom)
  const top = camera.y + height / (2 * zoom)
  const bottom = camera.y - height / (2 * zoom)

  let step = Math.max(1, settings.gridStep)
  while (step * zoom < 9) step *= 2
  const major = step * 5

  ctx.save()
  ctx.lineWidth = 1
  ctx.strokeStyle = 'rgba(163, 171, 179, 0.05)'
  ctx.beginPath()
  const startX = Math.floor(left / step) * step
  for (let x = startX; x <= right; x += step) {
    if (Math.abs(x / major - Math.round(x / major)) < 1e-6) continue
    const px = rc.sx(x)
    ctx.moveTo(Math.round(px) + 0.5, 0)
    ctx.lineTo(Math.round(px) + 0.5, height)
  }
  const startY = Math.floor(bottom / step) * step
  for (let y = startY; y <= top; y += step) {
    if (Math.abs(y / major - Math.round(y / major)) < 1e-6) continue
    const py = rc.sy(y)
    ctx.moveTo(0, Math.round(py) + 0.5)
    ctx.lineTo(width, Math.round(py) + 0.5)
  }
  ctx.stroke()

  ctx.strokeStyle = 'rgba(163, 171, 179, 0.11)'
  ctx.beginPath()
  const majorStartX = Math.floor(left / major) * major
  for (let x = majorStartX; x <= right; x += major) {
    const px = Math.round(rc.sx(x)) + 0.5
    ctx.moveTo(px, 0)
    ctx.lineTo(px, height)
  }
  const majorStartY = Math.floor(bottom / major) * major
  for (let y = majorStartY; y <= top; y += major) {
    const py = Math.round(rc.sy(y)) + 0.5
    ctx.moveTo(0, py)
    ctx.lineTo(width, py)
  }
  ctx.stroke()

  // Axes.
  if (left <= 0 && right >= 0) {
    ctx.strokeStyle = 'rgba(185, 192, 199, 0.2)'
    ctx.beginPath()
    const x0 = Math.round(rc.sx(0)) + 0.5
    ctx.moveTo(x0, 0)
    ctx.lineTo(x0, height)
    ctx.stroke()
  }
  if (bottom <= 0 && top >= 0) {
    ctx.strokeStyle = 'rgba(185, 192, 199, 0.16)'
    ctx.beginPath()
    const y0 = Math.round(rc.sy(0)) + 0.5
    ctx.moveTo(0, y0)
    ctx.lineTo(width, y0)
    ctx.stroke()
  }

  // Ruler labels.
  const majorPx = major * zoom
  if (majorPx >= 38) {
    ctx.font = font(11)
    ctx.fillStyle = 'rgba(168, 175, 183, 0.66)'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    for (let x = majorStartX; x <= right; x += major) {
      if (Math.abs(x) < 1e-6) continue
      const px = rc.sx(x)
      if (px < 28 || px > width - 28) continue
      ctx.fillText(`${Math.round(x)}`, px, 7)
    }
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    for (let y = majorStartY; y <= top; y += major) {
      if (Math.abs(y) < 1e-6) continue
      const py = rc.sy(y)
      if (py < 28 || py > height - 24) continue
      ctx.fillText(`${Math.round(y)}`, 7, py)
    }
    ctx.fillStyle = 'rgba(155, 163, 172, 0.32)'
    ctx.fillText('mm', 7, 14)
  }
  ctx.restore()
}

const drawBench = (ctx: CanvasRenderingContext2D, rc: RenderContext) => {
  const { compiled } = rc
  if (!Number.isFinite(compiled.bounds.minX)) return
  const pad = 34
  const b = boundsToScreen(
    {
      minX: compiled.bounds.minX - pad,
      minY: compiled.bounds.minY - pad,
      maxX: compiled.bounds.maxX + pad,
      maxY: compiled.bounds.maxY + pad,
    },
    rc.view,
  )
  if (b.w < 80 || b.h < 50) return
  ctx.save()
  ctx.strokeStyle = 'rgba(155, 163, 172, 0.12)'
  ctx.lineWidth = 1
  ctx.setLineDash([3, 6])
  ctx.strokeRect(b.x, b.y, b.w, b.h)
  ctx.setLineDash([])
  const arm = 16
  ctx.strokeStyle = 'rgba(211, 160, 84, 0.3)'
  ctx.lineWidth = 1
  const corners = [
    [b.x, b.y, 1, 1],
    [b.x + b.w, b.y, -1, 1],
    [b.x + b.w, b.y + b.h, -1, -1],
    [b.x, b.y + b.h, 1, -1],
  ] as const
  for (const [x, y, dx, dy] of corners) {
    ctx.beginPath()
    ctx.moveTo(x + dx * arm, y)
    ctx.lineTo(x, y)
    ctx.lineTo(x, y + dy * arm)
    ctx.stroke()
  }
  ctx.font = font(10.5, 500)
  ctx.fillStyle = 'rgba(168, 175, 183, 0.6)'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'bottom'
  ctx.fillText('OPTICAL PLANE  /  SCENE UNITS MM', b.x + 3, b.y - 5)
  ctx.restore()
}

/* ------------------------------------------------------------------ */
/* Heatmap + shadows                                                  */
/* ------------------------------------------------------------------ */

const heatStops: [number, [number, number, number, number]][] = [
  [0, [4, 10, 22, 0]],
  [0.13, [8, 34, 66, 100]],
  [0.3, [10, 84, 118, 160]],
  [0.48, [14, 134, 138, 190]],
  [0.64, [82, 168, 60, 208]],
  [0.8, [235, 196, 44, 224]],
  [1, [255, 101, 128, 240]],
]

const sampleHeat = (t: number): [number, number, number, number] => {
  const v = clamp(t, 0, 1)
  for (let i = 1; i < heatStops.length; i++) {
    const [p1, c1] = heatStops[i]
    const [p0, c0] = heatStops[i - 1]
    if (v <= p1) {
      const k = (v - p0) / Math.max(1e-6, p1 - p0)
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * k),
        Math.round(c0[1] + (c1[1] - c0[1]) * k),
        Math.round(c0[2] + (c1[2] - c0[2]) * k),
        Math.round(c0[3] + (c1[3] - c0[3]) * k),
      ]
    }
  }
  return heatStops[heatStops.length - 1][1]
}

const heatCache = new WeakMap<HeatmapData, HTMLCanvasElement>()

const getHeatCanvas = (heat: HeatmapData): HTMLCanvasElement => {
  const cached = heatCache.get(heat)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = heat.cols
  canvas.height = heat.rows
  const hctx = canvas.getContext('2d')
  if (!hctx) return canvas
  const image = hctx.createImageData(heat.cols, heat.rows)
  for (let j = 0; j < heat.rows; j++) {
    for (let i = 0; i < heat.cols; i++) {
      const source = heat.values[j * heat.cols + i] ?? 0
      const t = Math.sqrt(source / Math.max(1e-9, heat.max))
      const c = sampleHeat(t)
      const idx = ((heat.rows - 1 - j) * heat.cols + i) * 4
      image.data[idx] = c[0]
      image.data[idx + 1] = c[1]
      image.data[idx + 2] = c[2]
      image.data[idx + 3] = c[3]
    }
  }
  hctx.putImageData(image, 0, 0)
  heatCache.set(heat, canvas)
  return canvas
}

const drawHeatmap = (ctx: CanvasRenderingContext2D, rc: RenderContext) => {
  const heat = rc.summary?.heatmap
  if (!heat) return
  const canvas = getHeatCanvas(heat)
  const a = toScreen({ x: heat.bounds.minX, y: heat.bounds.maxY }, rc.view)
  const b = toScreen({ x: heat.bounds.maxX, y: heat.bounds.minY }, rc.view)
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  ctx.globalAlpha = 0.72
  ctx.imageSmoothingEnabled = true
  ctx.filter = 'blur(7px)'
  ctx.drawImage(canvas, a.x, a.y, b.x - a.x, b.y - a.y)
  ctx.filter = 'none'
  ctx.restore()
}

const convexHull = (points: Vec2[]): Vec2[] => {
  const pts = points.slice().sort((a, b) => a.x - b.x || a.y - b.y)
  if (pts.length < 3) return pts
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const lower: Vec2[] = []
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop()
    lower.push(p)
  }
  const upper: Vec2[] = []
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop()
    upper.push(p)
  }
  upper.pop()
  lower.pop()
  return lower.concat(upper)
}

const drawShadows = (ctx: CanvasRenderingContext2D, rc: RenderContext) => {
  if (!rc.settings.showIllumination) return
  const occluders = rc.compiled.objects.filter((co) => {
    const cls = co.object.material.cls
    return cls === 'opaque' || cls === 'mirror'
  })
  if (!occluders.length) return
  const lights = rc.scene.lights.filter((l) => l.enabled)
  if (!lights.length) return
  ctx.save()
  ctx.globalCompositeOperation = 'source-over'
  for (const light of lights.slice(0, 6)) {
    const samples: Vec2[] = []
    if (light.kind === 'area') {
      const axis = rotate({ x: 0, y: 1 }, light.rotation)
      for (let i = -1; i <= 1; i++) samples.push(add(light.position, mul(axis, (i * light.width) / 2.4)))
    } else {
      samples.push(light.position)
    }
    const directional = light.kind === 'directional' || light.kind === 'sun' || light.kind === 'parallel'
    const direction = fromAngle(light.rotation)
    for (const co of occluders) {
      const b = co.bounds
      if (
        !directional &&
        light.position.x > b.minX &&
        light.position.x < b.maxX &&
        light.position.y > b.minY &&
        light.position.y < b.maxY
      ) {
        continue
      }
      const corners = [
        { x: b.minX, y: b.minY },
        { x: b.maxX, y: b.minY },
        { x: b.maxX, y: b.maxY },
        { x: b.minX, y: b.maxY },
      ]
      const projected: Vec2[] = []
      for (const sample of samples) {
        if (directional) {
          for (const p of corners) {
            projected.push(p)
            projected.push(add(p, mul(direction, 2600)))
          }
        } else {
          for (const p of corners) {
            const d = norm(sub(p, sample))
            projected.push(p)
            projected.push(add(p, mul(d, Math.hypot(b.maxX - b.minX, b.maxY - b.minY) + 2400)))
          }
        }
      }
      const hull = convexHull(projected)
      if (hull.length < 3) continue
      const alpha = light.kind === 'area' ? 0.055 : 0.17
      ctx.beginPath()
      const first = toScreen(hull[0], rc.view)
      ctx.moveTo(first.x, first.y)
      for (let i = 1; i < hull.length; i++) {
        const p = toScreen(hull[i], rc.view)
        ctx.lineTo(p.x, p.y)
      }
      ctx.closePath()
      ctx.fillStyle = `rgba(0, 3, 8, ${alpha})`
      ctx.fill()
    }
  }
  ctx.restore()
}

/* ------------------------------------------------------------------ */
/* Materials and object bodies                                        */
/* ------------------------------------------------------------------ */

const drawObjectBase = (ctx: CanvasRenderingContext2D, rc: RenderContext, co: CompiledObject) => {
  const obj = co.object
  const mat = obj.material
  const tint = colorOf(mat.color)
  const b = boundsToScreen(co.bounds, rc.view)
  const glass = mat.cls === 'dielectric'
  const prism = obj.kind === 'prism'

  for (const poly of co.polygons) {
    if (poly.length < 3) continue
    ctx.beginPath()
    const first = toScreen(poly[0], rc.view)
    ctx.moveTo(first.x, first.y)
    for (let i = 1; i < poly.length; i++) {
      const p = toScreen(poly[i], rc.view)
      ctx.lineTo(p.x, p.y)
    }
    ctx.closePath()

    if (glass) {
      const g = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h)
      g.addColorStop(0, rgba(mixRGB(tint, { r: 1, g: 1, b: 1 }, 0.35), 0.155))
      g.addColorStop(0.38, rgba(tint, 0.052))
      g.addColorStop(0.72, rgba(mixRGB(tint, { r: 0.65, g: 0.9, b: 1 }, 0.25), 0.11))
      g.addColorStop(1, rgba(mixRGB(tint, { r: 1, g: 1, b: 1 }, 0.1), 0.07))
      ctx.fillStyle = g
      ctx.fill()
      if (obj.kind === 'glass-sphere') {
        const sheen = ctx.createRadialGradient(
          b.x + b.w * 0.32,
          b.y + b.h * 0.24,
          1,
          b.x + b.w * 0.45,
          b.y + b.h * 0.45,
          Math.max(b.w, b.h) * 0.65,
        )
        sheen.addColorStop(0, 'rgba(235, 253, 255, 0.18)')
        sheen.addColorStop(0.35, 'rgba(160, 225, 255, 0.04)')
        sheen.addColorStop(1, 'rgba(8, 10, 12, 0.12)')
        ctx.fillStyle = sheen
        ctx.fill()
      }
      if (prism) {
        const rainbow = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y)
        rainbow.addColorStop(0, 'rgba(90, 180, 255, 0.03)')
        rainbow.addColorStop(0.45, 'rgba(120, 255, 200, 0.035)')
        rainbow.addColorStop(0.72, 'rgba(255, 220, 120, 0.045)')
        rainbow.addColorStop(1, 'rgba(255, 110, 130, 0.035)')
        ctx.fillStyle = rainbow
        ctx.fill()
      }
    } else if (mat.cls === 'mirror') {
      const g = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h)
      g.addColorStop(0, '#363c42')
      g.addColorStop(0.45, '#1c2024')
      g.addColorStop(1, '#131619')
      ctx.fillStyle = g
      ctx.fill()
    } else if (mat.cls === 'opaque') {
      ctx.fillStyle = obj.kind === 'aperture' || obj.kind === 'slit' ? '#0c0e10' : '#1b1f23'
      ctx.fill()
    } else if (mat.cls === 'filter') {
      ctx.fillStyle = rgba(tint, 0.16)
      ctx.fill()
    } else if (mat.cls === 'diffuser') {
      ctx.fillStyle = 'rgba(190, 200, 210, 0.05)'
      ctx.fill()
    } else if (mat.cls === 'screen') {
      ctx.fillStyle = '#0e1113'
      ctx.fill()
    } else if (mat.cls === 'splitter') {
      ctx.fillStyle = 'rgba(211, 160, 84, 0.035)'
      ctx.fill()
    } else if (mat.cls === 'polarizer') {
      ctx.fillStyle = 'rgba(166, 174, 182, 0.04)'
      ctx.fill()
    } else {
      ctx.fillStyle = rgba(tint, 0.12)
      ctx.fill()
    }
  }

  if (co.screen) {
    const a = toScreen(co.screen.a, rc.view)
    const c = toScreen(co.screen.b, rc.view)
    ctx.save()
    ctx.lineCap = 'round'
    ctx.strokeStyle = 'rgba(5, 7, 8, 0.95)'
    ctx.lineWidth = 7
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(c.x, c.y)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(145, 152, 160, 0.5)'
    ctx.lineWidth = 1.25
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(c.x, c.y)
    ctx.stroke()
    ctx.restore()
  }

  for (const line of co.lines) {
    if (line.points.length < 2) continue
    const pts = line.points.map((p) => toScreen(p, rc.view))
    const role = line.role
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    if (role === 'mirror') {
      if (pts.length === 2) {
        const g = ctx.createLinearGradient(pts[0].x, pts[0].y, pts[1].x, pts[1].y)
        g.addColorStop(0, '#e6e9ec')
        g.addColorStop(0.35, '#a1a8af')
        g.addColorStop(0.7, '#f0f2f4')
        g.addColorStop(1, '#848c94')
        ctx.strokeStyle = 'rgba(5, 7, 8, 0.9)'
        ctx.lineWidth = 5.5
        ctx.beginPath()
        ctx.moveTo(pts[0].x, pts[0].y)
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
        ctx.stroke()
        ctx.strokeStyle = g
        ctx.lineWidth = 2.3
        ctx.stroke()
        ctx.strokeStyle = 'rgba(220, 226, 232, 0.1)'
        ctx.lineWidth = 7
        ctx.stroke()
      } else {
        ctx.strokeStyle = '#b4bbc2'
        ctx.lineWidth = 2.2
        ctx.beginPath()
        ctx.moveTo(pts[0].x, pts[0].y)
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
        ctx.stroke()
      }
    } else if (role === 'filter') {
      ctx.strokeStyle = rgba(tint, 0.72)
      ctx.lineWidth = 5
      ctx.shadowColor = rgba(tint, 0.5)
      ctx.shadowBlur = 10
      ctx.beginPath()
      ctx.moveTo(pts[0].x, pts[0].y)
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
      ctx.stroke()
      ctx.shadowBlur = 0
    } else if (role === 'depolarizer' as never) {
      // reserved
    } else {
      ctx.strokeStyle =
        role === 'screen'
          ? 'rgba(145, 152, 160, 0.5)'
          : role === 'splitter'
            ? 'rgba(90, 221, 247, 0.3)'
            : role === 'polarizer'
              ? 'rgba(155, 140, 255, 0.42)'
              : role === 'diffuser'
                ? 'rgba(190, 210, 230, 0.3)'
                : 'rgba(150, 177, 210, 0.4)'
      ctx.lineWidth = 1.1
      ctx.beginPath()
      ctx.moveTo(pts[0].x, pts[0].y)
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
      ctx.stroke()
    }
    ctx.restore()
  }
}

const drawObjectDetails = (ctx: CanvasRenderingContext2D, rc: RenderContext, co: CompiledObject) => {
  const obj = co.object
  const mat = obj.material
  const tint = colorOf(mat.color)
  const b = boundsToScreen(co.bounds, rc.view)
  const selected = rc.selectedType === 'object' && rc.selectedId === obj.id

  ctx.save()
  if (mat.cls === 'dielectric') {
    ctx.strokeStyle = selected ? 'rgba(224, 184, 122, 0.8)' : 'rgba(166, 198, 216, 0.4)'
    ctx.lineWidth = selected ? 1.5 : 1.05
    ctx.shadowColor = 'rgba(211, 160, 84, 0.25)'
    ctx.shadowBlur = selected ? 12 : 5
    for (const poly of co.polygons) {
      if (poly.length < 3) continue
      ctx.beginPath()
      const first = toScreen(poly[0], rc.view)
      ctx.moveTo(first.x, first.y)
      for (let i = 1; i < poly.length; i++) {
        const p = toScreen(poly[i], rc.view)
        ctx.lineTo(p.x, p.y)
      }
      ctx.closePath()
      ctx.stroke()
    }
    ctx.shadowBlur = 0
  } else if (mat.cls === 'opaque') {
    ctx.strokeStyle = 'rgba(81, 103, 132, 0.64)'
    ctx.lineWidth = 1
    for (const poly of co.polygons) {
      if (poly.length < 3) continue
      ctx.beginPath()
      const first = toScreen(poly[0], rc.view)
      ctx.moveTo(first.x, first.y)
      for (let i = 1; i < poly.length; i++) {
        const p = toScreen(poly[i], rc.view)
        ctx.lineTo(p.x, p.y)
      }
      ctx.closePath()
      ctx.stroke()
      if (obj.kind === 'opaque' || obj.kind === 'opaque-disc') {
        // Machined metal hatching.
        ctx.save()
        ctx.clip()
        ctx.strokeStyle = 'rgba(118, 142, 171, 0.12)'
        ctx.lineWidth = 0.8
        for (let x = b.x - b.h; x < b.x + b.w + b.h; x += 7) {
          ctx.beginPath()
          ctx.moveTo(x, b.y + b.h)
          ctx.lineTo(x + b.h, b.y)
          ctx.stroke()
        }
        ctx.restore()
      }
    }
  } else if (mat.cls === 'mirror') {
    const p = co.polygons[0]
    if (p) {
      ctx.strokeStyle = 'rgba(180, 213, 239, 0.52)'
      ctx.lineWidth = 1.1
      ctx.beginPath()
      const first = toScreen(p[0], rc.view)
      ctx.moveTo(first.x, first.y)
      for (let i = 1; i < p.length; i++) {
        const q = toScreen(p[i], rc.view)
        ctx.lineTo(q.x, q.y)
      }
      ctx.closePath()
      ctx.stroke()
    }
  } else if (mat.cls === 'filter') {
    ctx.strokeStyle = rgba(tint, 0.52)
    ctx.lineWidth = 1
    ctx.strokeRect(b.x, b.y, b.w, b.h)
  } else if (mat.cls === 'diffuser') {
    ctx.strokeStyle = 'rgba(190, 210, 230, 0.38)'
    ctx.lineWidth = 1
    ctx.setLineDash([2, 4])
    ctx.strokeRect(b.x, b.y, b.w, b.h)
    ctx.setLineDash([])
  } else if (mat.cls === 'polarizer') {
    ctx.strokeStyle = 'rgba(155, 140, 255, 0.4)'
    ctx.lineWidth = 1
    ctx.strokeRect(b.x, b.y, b.w, b.h)
  }

  if (obj.kind === 'screen' && co.screen) {
    const a = toScreen(co.screen.a, rc.view)
    const c = toScreen(co.screen.b, rc.view)
    // Tick scale along the detector.
    const length = dist(co.screen.a, co.screen.b)
    const tickStep = length > 300 ? 50 : 25
    const dir = norm(sub(co.screen.b, co.screen.a))
    const n = { x: -dir.y, y: dir.x }
    ctx.strokeStyle = 'rgba(126, 154, 186, 0.28)'
    ctx.lineWidth = 0.8
    for (let d = 0; d <= length; d += tickStep) {
      const p = toScreen(add(co.screen.a, mul(dir, d)), rc.view)
      const nn = { x: n.x, y: -n.y }
      ctx.beginPath()
      ctx.moveTo(p.x, p.y)
      ctx.lineTo(p.x + nn.x * 4, p.y + nn.y * 4)
      ctx.stroke()
    }
    ctx.strokeStyle = selected ? 'rgba(147, 242, 255, 0.8)' : 'rgba(110, 147, 185, 0.5)'
    ctx.lineWidth = selected ? 1.4 : 1
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(c.x, c.y)
    ctx.stroke()
  }

  if (co.lens) {
    const axis = fromAngle(obj.rotation)
    const center = obj.position
    const f = Math.max(20, obj.focalLength)
    const p1 = toScreen(sub(center, mul(axis, f)), rc.view)
    const p2 = toScreen(add(center, mul(axis, f)), rc.view)
    const a = toScreen(sub(center, mul(axis, f * 1.22)), rc.view)
    const c = toScreen(add(center, mul(axis, f * 1.22)), rc.view)
    ctx.save()
    ctx.strokeStyle = 'rgba(166, 174, 182, 0.26)'
    ctx.lineWidth = 0.8
    ctx.setLineDash([2, 5])
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(c.x, c.y)
    ctx.stroke()
    ctx.setLineDash([])
    for (const p of [p1, p2]) {
      ctx.strokeStyle = 'rgba(166, 174, 182, 0.65)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(p.x - 3, p.y - 3)
      ctx.lineTo(p.x + 3, p.y + 3)
      ctx.moveTo(p.x + 3, p.y - 3)
      ctx.lineTo(p.x - 3, p.y + 3)
      ctx.stroke()
      ctx.font = font(10.5, 500)
      ctx.fillStyle = 'rgba(169, 157, 255, 0.8)'
      ctx.fillText(obj.kind === 'lens-concave' ? 'F′' : 'F', p.x + 5, p.y - 5)
    }
    ctx.restore()
  }

  const label = obj.name
  const showLabel = rc.settings.showLabels || selected
  if (showLabel && rc.camera.zoom > 0.32) {
    const detail =
      obj.kind === 'screen'
        ? (() => {
            const profile = rc.summary?.screenProfiles[obj.id]
            return profile ? `peak ${formatValue(profile.peak, 2)}` : 'detector'
          })()
        : mat.cls === 'dielectric'
          ? `n ${mat.ior.toFixed(3)} · Abbe ${mat.abbe.toFixed(0)}`
          : mat.cls === 'mirror'
            ? `R ${(mat.reflectivity * 100).toFixed(0)}%`
            : obj.kind === 'slit'
              ? `${obj.slitCount} slits · d ${obj.slitSpacing.toFixed(0)} mm`
              : obj.kind === 'aperture'
                ? `opening ${obj.opening.toFixed(0)} mm`
                : mat.cls
    const text = selected ? `${label}  ·  ${detail}` : label
    drawPill(ctx, text, b.x, b.y - 10, {
      color: selected ? '#efdcc0' : 'rgba(176, 182, 189, 0.9)',
      border: selected ? 'rgba(211, 160, 84, 0.26)' : undefined,
      size: selected ? 11.5 : 11,
      maxWidth: 225,
    })
  }

  ctx.restore()
}

/* ------------------------------------------------------------------ */
/* Screen profiles                                                    */
/* ------------------------------------------------------------------ */

const drawScreenProfiles = (ctx: CanvasRenderingContext2D, rc: RenderContext) => {
  if (!rc.summary) return
  for (const co of rc.compiled.objects) {
    if (!co.screen) continue
    const profile = rc.summary.screenProfiles[co.object.id]
    if (!profile || profile.peak <= 0) continue
    const samples = profile.samples
    if (samples.length < 2) continue
    const points = samples.map((s) => toScreen(s.point, rc.view))
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineCap = 'round'
    const peak = Math.max(1e-9, profile.peak)
    // Halo
    for (let i = 1; i < points.length; i++) {
      const t = Math.sqrt(clamp(samples[i].intensity / peak, 0, 1))
      if (t < 0.01) continue
      const color = samples[i].color
      ctx.strokeStyle = rgba(color, 0.08 + t * 0.18)
      ctx.lineWidth = 18
      ctx.beginPath()
      ctx.moveTo(points[i - 1].x, points[i - 1].y)
      ctx.lineTo(points[i].x, points[i].y)
      ctx.stroke()
    }
    // Glowing footprint.
    for (let i = 1; i < points.length; i++) {
      const t = Math.sqrt(clamp(samples[i].intensity / peak, 0, 1))
      if (t < 0.008) continue
      const color = samples[i].color
      ctx.strokeStyle = rgba(mixRGB(color, { r: 1, g: 1, b: 1 }, 0.18), 0.16 + t * 0.8)
      ctx.lineWidth = 2.4 + t * 4
      ctx.beginPath()
      ctx.moveTo(points[i - 1].x, points[i - 1].y)
      ctx.lineTo(points[i].x, points[i].y)
      ctx.stroke()
    }
    // Crisp detector glow.
    const a = points[0]
    const c = points[points.length - 1]
    ctx.globalCompositeOperation = 'source-over'
    ctx.strokeStyle = 'rgba(228, 249, 255, 0.26)'
    ctx.lineWidth = 0.8
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(c.x, c.y)
    ctx.stroke()
    ctx.restore()
  }
}

/* ------------------------------------------------------------------ */
/* Rays and pulses                                                    */
/* ------------------------------------------------------------------ */

const pathInView = (points: Vec2[], rc: RenderContext): boolean => {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const p of points) {
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
    if (p.y < minY) minY = p.y
    if (p.y > maxY) maxY = p.y
  }
  const a = toScreen({ x: minX, y: maxY }, rc.view)
  const b = toScreen({ x: maxX, y: minY }, rc.view)
  return b.x >= -30 && a.x <= rc.width + 30 && b.y >= -30 && a.y <= rc.height + 30
}

const drawRays = (ctx: CanvasRenderingContext2D, rc: RenderContext) => {
  if (!rc.settings.showRays || !rc.trace) return
  const paths = rc.trace.paths
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const exposure = rc.settings.exposure
  const bloom = rc.settings.bloom

  if (bloom > 0.03) {
    for (let i = 0; i < paths.length; i++) {
      const path = paths[i]
      if (path.points.length < 2 || path.intensity < 0.018) continue
      if (!pathInView(path.points, rc)) continue
      const alpha = clamp(path.intensity * exposure * 0.055 * bloom, 0.004, 0.22)
      ctx.strokeStyle = rgba(path.color, alpha)
      ctx.lineWidth = 5 + bloom * 8
      ctx.beginPath()
      const first = toScreen(path.points[0], rc.view)
      ctx.moveTo(first.x, first.y)
      for (let j = 1; j < path.points.length; j++) {
        const p = toScreen(path.points[j], rc.view)
        ctx.lineTo(p.x, p.y)
      }
      ctx.stroke()
    }
  }

  for (let i = 0; i < paths.length; i++) {
    const path = paths[i]
    if (path.points.length < 2 || path.intensity < 0.006) continue
    if (!pathInView(path.points, rc)) continue
    const alpha = clamp(0.07 + path.intensity * exposure * 0.4, 0.03, 0.94)
    ctx.strokeStyle = rgba(path.color, alpha)
    ctx.lineWidth = 1 + Math.min(1.15, path.intensity * 0.25)
    ctx.beginPath()
    const first = toScreen(path.points[0], rc.view)
    ctx.moveTo(first.x, first.y)
    for (let j = 1; j < path.points.length; j++) {
      const p = toScreen(path.points[j], rc.view)
      ctx.lineTo(p.x, p.y)
    }
    ctx.stroke()
  }
  ctx.restore()
}

const drawPulses = (ctx: CanvasRenderingContext2D, rc: RenderContext) => {
  if (!rc.settings.showPulses || !rc.settings.showRays || !rc.trace) return
  const paths = rc.trace.paths
  if (!paths.length) return
  const stride = Math.max(1, Math.floor(paths.length / 170))
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < paths.length; i += stride) {
    const path = paths[i]
    if (path.points.length < 2 || path.intensity < 0.12) continue
    const points = path.points.map((p) => toScreen(p, rc.view))
    const lengths: number[] = [0]
    let total = 0
    for (let j = 1; j < points.length; j++) {
      total += Math.hypot(points[j].x - points[j - 1].x, points[j].y - points[j - 1].y)
      lengths.push(total)
    }
    if (total < 4) continue
    const phase = ((rc.time * 0.075 + i * 0.173) % 1 + 1) % 1
    const target = phase * total
    let seg = 1
    while (seg < lengths.length - 1 && lengths[seg] < target) seg++
    const t = (target - lengths[seg - 1]) / Math.max(1e-6, lengths[seg] - lengths[seg - 1])
    const px = points[seg - 1].x + (points[seg].x - points[seg - 1].x) * t
    const py = points[seg - 1].y + (points[seg].y - points[seg - 1].y) * t
    const color = path.color
    ctx.fillStyle = rgba(color, 0.16)
    ctx.beginPath()
    ctx.arc(px, py, 5.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = rgba(mixRGB(color, { r: 1, g: 1, b: 1 }, 0.55), 0.82)
    ctx.beginPath()
    ctx.arc(px, py, 1.45, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

/* ------------------------------------------------------------------ */
/* Light sources                                                      */
/* ------------------------------------------------------------------ */

const drawLights = (ctx: CanvasRenderingContext2D, rc: RenderContext) => {
  for (const light of rc.scene.lights) {
    const p = toScreen(light.position, rc.view)
    const color = lightColor(light)
    const selected = rc.selectedType === 'light' && rc.selectedId === light.id
    const hovered = rc.overlay.hover?.type === 'light' && rc.overlay.hover.id === light.id
    const alpha = light.enabled ? 1 : 0.38
    const radius = 8 + Math.min(9, Math.sqrt(Math.max(0, light.intensity)) * 2.2)
    ctx.save()
    ctx.globalAlpha = alpha

    // Volumetric halo.
    if (light.enabled) {
      const halo = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, radius * 3.2)
      halo.addColorStop(0, rgba(color, 0.38))
      halo.addColorStop(0.22, rgba(color, 0.15))
      halo.addColorStop(0.62, rgba(color, 0.035))
      halo.addColorStop(1, rgba(color, 0))
      ctx.fillStyle = halo
      ctx.beginPath()
      ctx.arc(p.x, p.y, radius * 3.2, 0, Math.PI * 2)
      ctx.fill()
    }

    ctx.translate(p.x, p.y)
    ctx.rotate(-(light.rotation * Math.PI) / 180)
    const stroke = light.enabled ? rgba(mixRGB(color, { r: 1, g: 1, b: 1 }, 0.45), 0.92) : 'rgba(148, 165, 188, 0.55)'
    ctx.strokeStyle = stroke
    ctx.fillStyle = light.enabled ? rgba(color, 0.25) : 'rgba(110, 125, 145, 0.2)'
    ctx.lineWidth = 1.4
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    if (light.kind === 'laser') {
      roundedPath(ctx, -22, -5, 20, 10, 3)
      ctx.fill()
      ctx.stroke()
      ctx.strokeStyle = rgba(color, 0.9)
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(-2, 0)
      ctx.lineTo(4, 0)
      ctx.stroke()
      ctx.fillStyle = 'rgba(235, 253, 255, 0.9)'
      ctx.beginPath()
      ctx.arc(4, 0, 1.4, 0, Math.PI * 2)
      ctx.fill()
    } else if (light.kind === 'parallel') {
      const half = Math.max(7, Math.min(30, light.beamWidth * rc.camera.zoom * 0.5))
      roundedPath(ctx, -17, -7, 12, 14, 3)
      ctx.fill()
      ctx.stroke()
      ctx.strokeStyle = rgba(color, 0.92)
      ctx.lineWidth = 2.2
      ctx.beginPath()
      ctx.moveTo(-5, -half)
      ctx.lineTo(-5, half)
      ctx.stroke()
      ctx.strokeStyle = rgba(color, 0.45)
      ctx.lineWidth = 1
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath()
        ctx.moveTo(-2, (i * half) / 1.5)
        ctx.lineTo(10, (i * half) / 1.5)
        ctx.stroke()
        ctx.fillStyle = rgba(color, 0.45)
        drawArrow(ctx, 10, (i * half) / 1.5, 1, 0, 3)
      }
    } else if (light.kind === 'area') {
      const half = Math.max(8, Math.min(36, light.width * rc.camera.zoom * 0.5))
      const g = ctx.createLinearGradient(0, -half, 0, half)
      g.addColorStop(0, rgba(color, 0.12))
      g.addColorStop(0.5, rgba(mixRGB(color, { r: 1, g: 1, b: 1 }, 0.6), 0.95))
      g.addColorStop(1, rgba(color, 0.12))
      ctx.strokeStyle = g
      ctx.lineWidth = 3.2
      ctx.beginPath()
      ctx.moveTo(0, -half)
      ctx.lineTo(0, half)
      ctx.stroke()
      ctx.strokeStyle = 'rgba(6, 12, 20, 0.9)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(2, -half)
      ctx.lineTo(2, half)
      ctx.stroke()
      ctx.fillStyle = rgba(color, 0.55)
      for (let i = -1; i <= 1; i++) drawArrow(ctx, 14, (i * half) / 1.8, 1, 0, 3)
    } else if (light.kind === 'spot') {
      const cone = (light.beamAngle * Math.PI) / 360
      ctx.fillStyle = rgba(color, 0.09)
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.arc(0, 0, 54, -cone, cone)
      ctx.closePath()
      ctx.fill()
      roundedPath(ctx, -10, -7, 13, 14, 3)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = 'rgba(232, 251, 255, 0.82)'
      ctx.beginPath()
      ctx.arc(2, 0, 2, 0, Math.PI * 2)
      ctx.fill()
    } else if (light.kind === 'sun') {
      ctx.fillStyle = rgba(mixRGB(color, { r: 1, g: 1, b: 1 }, 0.3), 0.18)
      ctx.beginPath()
      ctx.arc(0, 0, radius * 0.75, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = rgba(color, 0.8)
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        ctx.beginPath()
        ctx.moveTo(Math.cos(a) * (radius * 0.9), Math.sin(a) * (radius * 0.9))
        ctx.lineTo(Math.cos(a) * (radius * 1.35), Math.sin(a) * (radius * 1.35))
        ctx.stroke()
      }
      ctx.beginPath()
      ctx.arc(0, 0, radius * 0.55, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    } else if (light.kind === 'directional') {
      ctx.beginPath()
      ctx.arc(0, 0, 5, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath()
        ctx.moveTo(-14, i * 5)
        ctx.lineTo(7, i * 5)
        ctx.stroke()
        ctx.fillStyle = stroke
        drawArrow(ctx, 10, i * 5, 1, 0, 3.5)
      }
    } else if (light.kind === 'rgb') {
      for (let i = 0; i < 3; i++) {
        const offset = (i - 1) * 3.5
        ctx.fillStyle = `rgba(${Math.round(color.r * 255)}, ${Math.round(color.g * 255)}, ${Math.round(color.b * 255)}, ${0.15 + i * 0.1})`
        ctx.beginPath()
        ctx.arc(offset, -offset, 6.5, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = 'rgba(220, 250, 255, 0.55)'
        ctx.lineWidth = 0.8
        ctx.stroke()
      }
    } else {
      ctx.beginPath()
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = 'rgba(240, 254, 255, 0.92)'
      ctx.beginPath()
      ctx.arc(0, 0, 1.7, 0, Math.PI * 2)
      ctx.fill()
    }

    if (!light.enabled) {
      ctx.strokeStyle = 'rgba(255, 107, 138, 0.75)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(-9, 9)
      ctx.lineTo(9, -9)
      ctx.stroke()
    }
    ctx.restore()

    if (selected || hovered) {
      ctx.save()
      ctx.strokeStyle = selected ? 'rgba(211, 160, 84, 0.85)' : 'rgba(211, 160, 84, 0.38)'
      ctx.lineWidth = selected ? 1.2 : 0.9
      ctx.setLineDash(selected ? [3, 3] : [2, 4])
      ctx.beginPath()
      ctx.arc(p.x, p.y, 21, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }

    if (rc.settings.showLabels || selected) {
      const suffix = light.enabled ? '' : '  OFF'
      const detail = `${light.kind.toUpperCase()}  ·  ${light.colorMode === 'mono' ? `${light.wavelength} nm` : sourceRGB(light) ? light.color.toUpperCase() : ''}${suffix}`
      drawPill(ctx, selected ? `${light.name}  ·  ${detail}` : light.name, p.x + 14, p.y - 15, {
        color: selected ? '#efdcc0' : 'rgba(157, 180, 207, 0.82)',
        border: selected ? 'rgba(211, 160, 84, 0.24)' : undefined,
        size: selected ? 8 : 7.5,
        maxWidth: 220,
      })
    }
  }
}

/* ------------------------------------------------------------------ */
/* Selection + interaction overlay                                    */
/* ------------------------------------------------------------------ */

const drawSelection = (ctx: CanvasRenderingContext2D, rc: RenderContext) => {
  const frame = selectionFrame(rc.scene, rc.selectedType, rc.selectedId, rc.view, rc.compiled)
  if (!frame) return
  ctx.save()
  ctx.strokeStyle = 'rgba(211, 160, 84, 0.72)'
  ctx.lineWidth = 1
  ctx.setLineDash([3, 3])
  ctx.strokeRect(frame.x, frame.y, frame.w, frame.h)
  ctx.setLineDash([])

  if (frame.rotatable) {
    ctx.strokeStyle = 'rgba(211, 160, 84, 0.48)'
    ctx.beginPath()
    ctx.moveTo(frame.cx, frame.y)
    ctx.lineTo(frame.rotate.x, frame.rotate.y)
    ctx.stroke()
    ctx.fillStyle = '#141210'
    ctx.strokeStyle = 'rgba(226, 184, 120, 0.9)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.arc(frame.rotate.x, frame.rotate.y, 3.7, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }

  if (frame.resizable) {
    const handles = [
      ...frame.corners,
      frame.east,
      frame.north,
    ]
    for (let i = 0; i < handles.length; i++) {
      const h = handles[i]
      const s = i < 4 ? 5.5 : 4.2
      ctx.fillStyle = '#141210'
      ctx.strokeStyle = 'rgba(145, 241, 255, 0.86)'
      ctx.lineWidth = 1
      ctx.beginPath()
      if (i < 4) {
        ctx.rect(h.x - s / 2, h.y - s / 2, s, s)
      } else {
        ctx.moveTo(h.x, h.y - s)
        ctx.lineTo(h.x + s, h.y)
        ctx.lineTo(h.x, h.y + s)
        ctx.lineTo(h.x - s, h.y)
        ctx.closePath()
      }
      ctx.fill()
      ctx.stroke()
    }
  }
  ctx.restore()
}

const drawAngles = (ctx: CanvasRenderingContext2D, rc: RenderContext) => {
  if (!rc.summary || (!rc.settings.showAngles && !rc.selectedId)) return
  const events = rc.summary.eventsByObject
  const selected = rc.selectedType === 'object' ? rc.selectedId : null
  const candidates: { objectId: string; event: (typeof events)[string][number] }[] = []
  if (selected && events[selected]) {
    for (const event of events[selected].slice(0, 7)) candidates.push({ objectId: selected, event })
  } else if (rc.settings.showAngles) {
    const center = toScreen({ x: rc.camera.x, y: rc.camera.y }, rc.view)
    const all = Object.entries(events).flatMap(([objectId, list]) => list.map((event) => ({ objectId, event })))
    all.sort(
      (a, b) =>
        Math.hypot(toScreen(a.event.point, rc.view).x - center.x, toScreen(a.event.point, rc.view).y - center.y) -
        Math.hypot(toScreen(b.event.point, rc.view).x - center.x, toScreen(b.event.point, rc.view).y - center.y),
    )
    candidates.push(...all.slice(0, 5))
  }
  if (!candidates.length) return

  ctx.save()
  ctx.lineCap = 'round'
  for (const { event } of candidates) {
    const p = toScreen(event.point, rc.view)
    if (p.x < -20 || p.x > rc.width + 20 || p.y < -20 || p.y > rc.height + 20) continue
    const n = { x: event.normal.x, y: -event.normal.y }
    const inc = { x: -event.incident.x, y: event.incident.y }
    const ref = event.reflected ? { x: event.reflected.x, y: -event.reflected.y } : null
    const tra = event.refracted ? { x: event.refracted.x, y: -event.refracted.y } : null
    const scale = 24

    ctx.strokeStyle = 'rgba(151, 169, 193, 0.5)'
    ctx.lineWidth = 0.9
    ctx.setLineDash([2, 3])
    ctx.beginPath()
    ctx.moveTo(p.x - n.x * 20, p.y - n.y * 20)
    ctx.lineTo(p.x + n.x * 20, p.y + n.y * 20)
    ctx.stroke()
    ctx.setLineDash([])

    ctx.strokeStyle = 'rgba(220, 225, 230, 0.55)'
    ctx.beginPath()
    ctx.moveTo(p.x, p.y)
    ctx.lineTo(p.x + inc.x * scale, p.y + inc.y * scale)
    ctx.stroke()
    if (ref) {
      ctx.strokeStyle = 'rgba(211, 160, 84, 0.75)'
      ctx.beginPath()
      ctx.moveTo(p.x, p.y)
      ctx.lineTo(p.x + ref.x * scale, p.y + ref.y * scale)
      ctx.stroke()
    }
    if (tra) {
      ctx.strokeStyle = 'rgba(211, 160, 84, 0.72)'
      ctx.beginPath()
      ctx.moveTo(p.x, p.y)
      ctx.lineTo(p.x + tra.x * scale, p.y + tra.y * scale)
      ctx.stroke()
    }

    const refAngle = event.angleReflected ?? event.angleRefracted
    const arcRadius = 16
    const normalAngle = Math.atan2(n.y, n.x)
    const incAngle = Math.atan2(inc.y, inc.x)
    ctx.strokeStyle = 'rgba(220, 225, 230, 0.45)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(p.x, p.y, arcRadius, normalAngle, incAngle, incAngle < normalAngle)
    ctx.stroke()
    if (ref) {
      const refAngleScreen = Math.atan2(ref.y, ref.x)
      ctx.strokeStyle = 'rgba(211, 160, 84, 0.52)'
      ctx.beginPath()
      ctx.arc(p.x, p.y, arcRadius + 4, normalAngle, refAngleScreen, refAngleScreen < normalAngle)
      ctx.stroke()
    }

    const label = `θᵢ ${event.angleIncident.toFixed(1)}°${refAngle !== undefined ? `  θ${event.tir ? 'ᵣ' : event.refracted ? 'ₜ' : 'ᵣ'} ${refAngle.toFixed(1)}°` : ''}`
    drawPill(ctx, label, p.x + 27, p.y - 19, {
      color: event.tir ? '#ffd27a' : '#e8d4b6',
      border: 'rgba(211, 160, 84, 0.16)',
      size: 10,
      maxWidth: 190,
    })
    if (event.tir) {
      drawPill(ctx, 'TOTAL INTERNAL REFLECTION', p.x + 27, p.y - 3, {
        color: '#ffce6a',
        border: 'rgba(255, 200, 87, 0.22)',
        size: 9.5,
        maxWidth: 200,
      })
    }
  }
  ctx.restore()
}

const drawProbes = (ctx: CanvasRenderingContext2D, rc: RenderContext) => {
  if (!rc.summary) return
  for (const reading of rc.summary.probes) {
    const probe = rc.scene.probes.find((p) => p.id === reading.id)
    if (!probe) continue
    const p = toScreen(reading.point, rc.view)
    const selected = rc.selectedType === 'probe' && rc.selectedId === probe.id
    const hovered = rc.overlay.hover?.type === 'probe' && rc.overlay.hover.id === probe.id
    const color = reading.color
    ctx.save()
    ctx.strokeStyle = selected ? 'rgba(211, 160, 84, 0.95)' : 'rgba(143, 167, 197, 0.58)'
    ctx.lineWidth = selected ? 1.4 : 1
    ctx.beginPath()
    ctx.arc(p.x, p.y, 9, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(p.x - 13, p.y)
    ctx.lineTo(p.x - 4, p.y)
    ctx.moveTo(p.x + 4, p.y)
    ctx.lineTo(p.x + 13, p.y)
    ctx.moveTo(p.x, p.y - 13)
    ctx.lineTo(p.x, p.y - 4)
    ctx.moveTo(p.x, p.y + 4)
    ctx.lineTo(p.x, p.y + 13)
    ctx.stroke()
    if (reading.intensity > 0) {
      ctx.fillStyle = rgba(color, 0.18)
      ctx.beginPath()
      ctx.arc(p.x, p.y, 6, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = selected ? '#f0e1ca' : 'rgba(210, 231, 247, 0.82)'
    ctx.beginPath()
    ctx.arc(p.x, p.y, 1.7, 0, Math.PI * 2)
    ctx.fill()
    if (selected || hovered) {
      ctx.strokeStyle = 'rgba(211, 160, 84, 0.55)'
      ctx.setLineDash([2, 3])
      ctx.beginPath()
      ctx.arc(p.x, p.y, 15, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
    }
    drawPill(ctx, `${probe.label}  E ${formatValue(reading.intensity, 2)}`, p.x + 14, p.y - 13, {
      color: selected ? '#f0e1ca' : 'rgba(157, 180, 207, 0.82)',
      border: selected ? 'rgba(211, 160, 84, 0.2)' : undefined,
      size: 10,
      maxWidth: 170,
    })
    ctx.restore()
  }
}

/* ------------------------------------------------------------------ */
/* Wave optics inset                                                  */
/* ------------------------------------------------------------------ */

const drawWaveInset = (ctx: CanvasRenderingContext2D, rc: RenderContext) => {
  if (!rc.settings.showWaveOptics || !rc.summary) return
  if (rc.width < 700 || rc.height < 460) return
  const patterns = Object.values(rc.summary.wavePatterns)
  if (!patterns.length) return
  const selectedSlit = rc.selectedType === 'object' ? rc.selectedId : null
  const pattern: WavePattern =
    (selectedSlit ? patterns.find((p) => p.slitId === selectedSlit) : undefined) ??
    patterns[0]
  if (!pattern.samples.length) return

  const w = 276
  const h = 122
  const x = rc.width - w - 14
  const y = 56
  ctx.save()
  ctx.fillStyle = 'rgba(5, 10, 18, 0.82)'
  roundedPath(ctx, x, y, w, h, 6)
  ctx.fill()
  ctx.strokeStyle = 'rgba(58, 85, 113, 0.55)'
  ctx.lineWidth = 1
  ctx.stroke()

  ctx.font = font(10.5, 500)
  ctx.fillStyle = 'rgba(123, 154, 189, 0.8)'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText('FAR-FIELD INTERFERENCE', x + 10, y + 8)
  ctx.fillStyle = 'rgba(95, 113, 140, 0.72)'
  ctx.textAlign = 'right'
  ctx.fillText(pattern.coherent ? 'MONOCHROMATIC' : 'POLYCHROMATIC', x + w - 10, y + 8)

  const px = x + 10
  const py = y + 25
  const pw = w - 20
  const ph = h - 48
  ctx.strokeStyle = 'rgba(88, 120, 154, 0.16)'
  ctx.lineWidth = 0.7
  for (let i = 0; i <= 4; i++) {
    const yy = py + (ph * i) / 4
    ctx.beginPath()
    ctx.moveTo(px, yy)
    ctx.lineTo(px + pw, yy)
    ctx.stroke()
  }
  for (let i = 0; i <= 6; i++) {
    const xx = px + (pw * i) / 6
    ctx.beginPath()
    ctx.moveTo(xx, py)
    ctx.lineTo(xx, py + ph)
    ctx.stroke()
  }

  const values = pattern.samples.map((s) => s.intensity)
  const max = Math.max(...values, 1e-9)
  const gradient = ctx.createLinearGradient(px, py, px + pw, py)
  gradient.addColorStop(0, 'rgba(211, 160, 84, 0.08)')
  gradient.addColorStop(0.5, 'rgba(211, 160, 84, 0.4)')
  gradient.addColorStop(1, 'rgba(166, 174, 182, 0.08)')
  ctx.beginPath()
  ctx.moveTo(px, py + ph)
  for (let i = 0; i < pattern.samples.length; i++) {
    const xx = px + (i / (pattern.samples.length - 1)) * pw
    const yy = py + ph - (pattern.samples[i].intensity / max) * ph
    ctx.lineTo(xx, yy)
  }
  ctx.lineTo(px + pw, py + ph)
  ctx.closePath()
  ctx.fillStyle = gradient
  ctx.fill()
  ctx.beginPath()
  for (let i = 0; i < pattern.samples.length; i++) {
    const xx = px + (i / (pattern.samples.length - 1)) * pw
    const yy = py + ph - (pattern.samples[i].intensity / max) * ph
    if (i === 0) ctx.moveTo(xx, yy)
    else ctx.lineTo(xx, yy)
  }
  ctx.strokeStyle = 'rgba(126, 238, 255, 0.9)'
  ctx.lineWidth = 1.2
  ctx.stroke()

  ctx.font = font(10.5)
  ctx.fillStyle = 'rgba(156, 184, 214, 0.82)'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'bottom'
  ctx.fillText(`λ ${pattern.wavelength.toFixed(0)} nm`, px, y + h - 9)
  ctx.textAlign = 'center'
  ctx.fillText(`d ${pattern.slitSpacing.toFixed(1)} mm`, px + pw / 2, y + h - 9)
  ctx.textAlign = 'right'
  ctx.fillStyle = 'rgba(139, 220, 240, 0.9)'
  ctx.fillText(`Δy ${(pattern.fringeSpacing * 1000).toFixed(2)} µm`, px + pw, y + h - 9)
  ctx.fillStyle = 'rgba(95, 113, 140, 0.7)'
  ctx.textAlign = 'left'
  ctx.font = font(10.5)
  ctx.fillText('scalar far-field approximation  ·  display scale exaggerated', x + 10, y + h - 21)
  ctx.restore()
}

/* ------------------------------------------------------------------ */
/* Cursor + measurement overlay                                       */
/* ------------------------------------------------------------------ */

const drawCursor = (ctx: CanvasRenderingContext2D, rc: RenderContext) => {
  const cursor = rc.overlay.cursor
  if (!cursor) return
  const p = toScreen(cursor, rc.view)
  if (p.x < 0 || p.x > rc.width || p.y < 0 || p.y > rc.height) return
  ctx.save()
  ctx.strokeStyle = 'rgba(142, 215, 239, 0.32)'
  ctx.lineWidth = 0.8
  ctx.beginPath()
  ctx.moveTo(p.x - 6, p.y)
  ctx.lineTo(p.x - 2, p.y)
  ctx.moveTo(p.x + 2, p.y)
  ctx.lineTo(p.x + 6, p.y)
  ctx.moveTo(p.x, p.y - 6)
  ctx.lineTo(p.x, p.y - 2)
  ctx.moveTo(p.x, p.y + 2)
  ctx.lineTo(p.x, p.y + 6)
  ctx.stroke()
  if (rc.settings.showGrid) {
    const label = `${cursor.x.toFixed(1)}, ${cursor.y.toFixed(1)}`
    const px = Math.min(rc.width - 110, p.x + 12)
    const py = Math.min(rc.height - 24, Math.max(18, p.y + 18))
    ctx.font = font(10.5)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const tw = ctx.measureText(label).width
    ctx.fillStyle = 'rgba(4, 8, 14, 0.7)'
    roundedPath(ctx, px - 4, py - 8, tw + 8, 16, 3)
    ctx.fill()
    ctx.fillStyle = 'rgba(137, 170, 203, 0.72)'
    ctx.fillText(label, px, py)
  }
  ctx.restore()
}

const drawMeasurementOverlay = (ctx: CanvasRenderingContext2D, rc: RenderContext) => {
  const cursor = rc.overlay.cursor
  const distance = rc.overlay.distance
  if (distance) {
    const a = toScreen(distance.a, rc.view)
    const bWorld = distance.b ?? cursor
    if (bWorld) {
      const b = toScreen(bWorld, rc.view)
      ctx.save()
      ctx.strokeStyle = 'rgba(211, 160, 84, 0.72)'
      ctx.lineWidth = 1.2
      ctx.setLineDash([4, 4])
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
      ctx.setLineDash([])
      for (const p of [a, b]) {
        ctx.fillStyle = '#141210'
        ctx.strokeStyle = 'rgba(226, 184, 120, 0.9)'
        ctx.lineWidth = 1.1
        ctx.beginPath()
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
      }
      const label = `${dist(distance.a, bWorld).toFixed(1)} mm   ${angleOf(sub(bWorld, distance.a)).toFixed(1)}°`
      drawPill(ctx, label, (a.x + b.x) / 2, (a.y + b.y) / 2 - 13, {
        color: '#ead6b8',
        border: 'rgba(211, 160, 84, 0.24)',
        size: 10.5,
        align: 'center',
      })
      ctx.restore()
    }
  }

  const angle = rc.overlay.angle
  if (angle && angle.points.length) {
    const pts = angle.points.map((p) => toScreen(p, rc.view))
    if (pts.length >= 2) {
      const end = cursor ? toScreen(cursor, rc.view) : null
      ctx.save()
      ctx.strokeStyle = 'rgba(166, 174, 182, 0.72)'
      ctx.lineWidth = 1.1
      ctx.setLineDash([4, 4])
      ctx.beginPath()
      ctx.moveTo(pts[0].x, pts[0].y)
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
      if (end && pts.length < 3) ctx.lineTo(end.x, end.y)
      ctx.stroke()
      ctx.setLineDash([])
      for (const p of pts) {
        ctx.fillStyle = '#141210'
        ctx.strokeStyle = 'rgba(183, 171, 255, 0.9)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.arc(p.x, p.y, 3.6, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
      }
      if (pts.length >= 3) {
        const v = pts[1]
        const a = sub(pts[0], pts[1])
        const b = sub(pts[2], pts[1])
        const aa = Math.atan2(a.y, a.x)
        const ba = Math.atan2(b.y, b.x)
        let deg = ((ba - aa) * 180) / Math.PI
        while (deg < 0) deg += 360
        if (deg > 180) deg = 360 - deg
        const r = Math.min(42, Math.min(Math.hypot(a.x, a.y), Math.hypot(b.x, b.y)) * 0.45)
        ctx.strokeStyle = 'rgba(211, 160, 84, 0.8)'
        ctx.lineWidth = 1.1
        ctx.beginPath()
        ctx.arc(v.x, v.y, Math.max(14, r), aa, ba, ba < aa)
        ctx.stroke()
        drawPill(ctx, `${deg.toFixed(1)}°`, v.x, v.y - 28, {
          color: '#f0e1ca',
          border: 'rgba(166, 174, 182, 0.28)',
          size: 11,
          align: 'center',
        })
      }
      ctx.restore()
    }
  }
}

/* ------------------------------------------------------------------ */
/* Public draw entry                                                  */
/* ------------------------------------------------------------------ */

export const drawScene = (input: SceneRenderInput): void => {
  const { ctx, dpr, width, height } = input
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  ctx.lineCap = 'butt'
  ctx.lineJoin = 'miter'

  const compiled = getCompiledScene(input.scene)
  const rc: RenderContext = {
    ...input,
    view: { width, height, camera: input.camera },
    compiled,
    sx: (x) => (x - input.camera.x) * input.camera.zoom + width / 2,
    sy: (y) => height / 2 - (y - input.camera.y) * input.camera.zoom,
  }

  drawBackground(ctx, width, height)
  drawHeatmap(ctx, rc)
  drawShadows(ctx, rc)
  drawGrid(ctx, rc)
  drawBench(ctx, rc)

  for (const co of compiled.objects) drawObjectBase(ctx, rc, co)
  drawRays(ctx, rc)
  drawPulses(ctx, rc)
  drawScreenProfiles(ctx, rc)
  for (const co of compiled.objects) drawObjectDetails(ctx, rc, co)

  // Object rim illumination from the physical summary.
  if (input.settings.showIllumination && input.summary) {
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (const co of compiled.objects) {
      const lighting = input.summary.objectLighting[co.object.id]
      if (!lighting) continue
      for (const seg of lighting.segments) {
        const a = toScreen(seg.a, rc.view)
        const b = toScreen(seg.b, rc.view)
        const alpha = clamp(0.04 + Math.log1p(seg.intensity) * 0.1, 0.02, 0.5)
        ctx.strokeStyle = rgba(seg.color, alpha)
        ctx.lineWidth = 2.2
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.stroke()
      }
    }
    ctx.restore()
  }

  drawLights(ctx, rc)
  drawAngles(ctx, rc)
  drawProbes(ctx, rc)
  drawSelection(ctx, rc)
  drawWaveInset(ctx, rc)
  drawMeasurementOverlay(ctx, rc)
  drawCursor(ctx, rc)

  // Status readout stays in canvas so screenshots include the physical state.
  if (rc.trace) {
    ctx.save()
    ctx.font = font(11)
    ctx.fillStyle = 'rgba(150, 159, 168, 0.84)'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'bottom'
    ctx.fillText(
      `${rc.trace.rayCount.toLocaleString()} rays  ·  ${rc.trace.paths.length.toLocaleString()} paths  ·  ${rc.trace.durationMs.toFixed(1)} ms${rc.trace.truncated ? '  ·  budget limited' : ''}`,
      14,
      height - 14,
    )
    ctx.restore()
  }
}

export const drawMiniIcon = (
  ctx: CanvasRenderingContext2D,
  kind: string,
  x: number,
  y: number,
  size: number,
  color: string,
) => {
  ctx.save()
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = 1.35
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const s = size / 2
  ctx.translate(x, y)
  const p = (points: number[][]): void => {
    ctx.beginPath()
    points.forEach(([px, py], i) => {
      if (i === 0) ctx.moveTo(px * s, py * s)
      else ctx.lineTo(px * s, py * s)
    })
    ctx.stroke()
  }
  if (kind === 'laser' || kind === 'parallel') {
    p([[-0.8, -0.25], [0.2, -0.25], [0.2, 0.25], [-0.8, 0.25], [-0.8, -0.25]])
    p([[0.25, 0], [0.9, 0]])
    p([[0.55, -0.18], [0.9, 0], [0.55, 0.18]])
  } else if (kind === 'point' || kind === 'rgb') {
    ctx.beginPath()
    ctx.arc(0, 0, s * 0.34, 0, Math.PI * 2)
    ctx.stroke()
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      p([[Math.cos(a) * 0.52, Math.sin(a) * 0.52], [Math.cos(a) * 0.82, Math.sin(a) * 0.82]])
    }
  } else if (kind === 'sun') {
    ctx.beginPath()
    ctx.arc(0, 0, s * 0.32, 0, Math.PI * 2)
    ctx.stroke()
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      p([[Math.cos(a) * 0.52, Math.sin(a) * 0.52], [Math.cos(a) * 0.9, Math.sin(a) * 0.9]])
    }
  } else if (kind === 'spot' || kind === 'area' || kind === 'directional') {
    p([[-0.7, -0.45], [0.35, -0.45], [0.35, 0.45], [-0.7, 0.45], [-0.7, -0.45]])
    p([[0.35, -0.3], [0.9, -0.65]])
    p([[0.35, 0.3], [0.9, 0.65]])
  } else if (kind === 'mirror-flat' || kind === 'mirror-curved') {
    p([[-0.7, 0.6], [0.2, -0.55]])
    p([[0.25, -0.6], [0.75, -0.6]])
    p([[0.12, -0.3], [0.6, 0.1]])
  } else if (kind === 'lens-convex') {
    ctx.beginPath()
    ctx.ellipse(0, 0, s * 0.26, s * 0.7, 0, 0, Math.PI * 2)
    ctx.stroke()
    p([[0, -0.8], [0, 0.8]])
  } else if (kind === 'lens-concave') {
    p([[-0.25, -0.7], [0.15, -0.2], [0.15, 0.2], [-0.25, 0.7]])
    p([[0.25, -0.7], [-0.15, -0.2], [-0.15, 0.2], [0.25, 0.7]])
  } else if (kind === 'prism') {
    p([[-0.65, 0.55], [0, -0.65], [0.65, 0.55], [-0.65, 0.55]])
    p([[-0.4, 0.25], [0.45, 0.25]])
  } else if (kind === 'glass-block' || kind === 'glass-sphere') {
    if (kind === 'glass-sphere') {
      ctx.beginPath()
      ctx.arc(0, 0, s * 0.64, 0, Math.PI * 2)
      ctx.stroke()
    } else {
      p([[-0.6, -0.55], [0.6, -0.55], [0.6, 0.55], [-0.6, 0.55], [-0.6, -0.55]])
    }
  } else if (kind === 'opaque' || kind === 'opaque-disc') {
    ctx.beginPath()
    if (kind === 'opaque-disc') ctx.arc(0, 0, s * 0.6, 0, Math.PI * 2)
    else ctx.rect(-s * 0.6, -s * 0.6, s * 1.2, s * 1.2)
    ctx.fill()
  } else if (kind === 'filter') {
    p([[-0.7, -0.6], [0.7, -0.6], [0.7, 0.6], [-0.7, 0.6], [-0.7, -0.6]])
    for (let i = -0.4; i <= 0.4; i += 0.4) p([[i, -0.6], [i, 0.6]])
  } else if (kind === 'diffuser') {
    p([[-0.4, -0.7], [0.4, -0.7], [0.4, 0.7], [-0.4, 0.7], [-0.4, -0.7]])
    for (let i = -0.5; i <= 0.5; i += 0.25) {
      ctx.beginPath()
      ctx.arc((i * s) / 1.4, (i % 0.5) * 8, 1, 0, Math.PI * 2)
      ctx.fill()
    }
  } else if (kind === 'fiber') {
    ctx.beginPath()
    ctx.arc(0, -s * 0.3, s * 0.55, 0.2, Math.PI - 0.2)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, -s * 0.3, s * 0.8, 0.25, Math.PI - 0.25)
    ctx.stroke()
  } else if (kind === 'aperture') {
    p([[-0.7, -0.65], [0.7, -0.65]])
    p([[-0.7, 0.65], [0.7, 0.65]])
    p([[-0.7, -0.65], [-0.7, 0.65]])
    p([[0.7, -0.65], [0.7, 0.65]])
    p([[-0.7, 0], [-0.25, 0]])
    p([[0.25, 0], [0.7, 0]])
  } else if (kind === 'slit') {
    p([[-0.7, -0.65], [0.7, -0.65]])
    p([[-0.7, 0.65], [0.7, 0.65]])
    p([[-0.2, -0.65], [-0.2, 0.65]])
    p([[0.2, -0.65], [0.2, 0.65]])
  } else if (kind === 'beam-splitter') {
    p([[-0.55, 0.55], [0.55, -0.55]])
    p([[-0.7, 0.7], [0.7, 0.7]])
    p([[-0.7, 0.7], [-0.7, -0.7]])
  } else if (kind === 'polarizer') {
    p([[-0.55, -0.7], [0.55, -0.7], [0.55, 0.7], [-0.55, 0.7], [-0.55, -0.7]])
    for (let i = -0.5; i <= 0.5; i += 0.33) p([[i, -0.55], [i + 0.35, 0.55]])
  } else if (kind === 'screen') {
    p([[-0.7, -0.6], [0.7, -0.6]])
    p([[-0.7, 0.6], [0.7, 0.6]])
    p([[-0.7, -0.6], [-0.7, 0.6]])
    p([[0.7, -0.6], [0.7, 0.6]])
    for (let i = -0.4; i <= 0.4; i += 0.4) p([[i, -0.6], [i, 0.6]])
  } else {
    ctx.beginPath()
    ctx.arc(0, 0, s * 0.45, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
}

export { drawPill, font }
