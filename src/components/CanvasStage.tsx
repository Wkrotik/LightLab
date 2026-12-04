import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpen,
  Camera,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  Flame,
  Focus,
  Lock,
  Maximize2,
  MousePointer2,
  Ruler,
  ScanLine,
  SlidersHorizontal,
  Trash2,
  Triangle,
  Unlock,
} from 'lucide-react'
import type { LightKind, Material, ObjectKind, Vec2 } from '../engine/types'
import { getCompiledScene } from '../render2d/hit'
import { selectionFrame, hitHandle, pickAt, type HandleKind, type SelectionType } from '../render2d/hit'
import { drawScene, type CanvasOverlay } from '../render2d/draw'
import { toWorld } from '../render2d/viewport'
import { useStore } from '../store/useStore'
import { SettingsPanel } from './SettingsPanel'

interface CanvasSize {
  width: number
  height: number
}

type DragMode =
  | { mode: 'pan'; startScreen: Vec2; camera: { x: number; y: number } }
  | {
      mode: 'move'
      type: SelectionType
      id: string
      startWorld: Vec2
      origin: Vec2
      moved: boolean
    }
  | {
      mode: 'resize'
      type: SelectionType
      id: string
      handle: HandleKind
      startScreen: Vec2
      originWidth: number
      originHeight: number
      originRadius: number
      moved: boolean
    }
  | {
      mode: 'rotate'
      type: SelectionType
      id: string
      startAngle: number
      originRotation: number
      center: Vec2
      moved: boolean
    }

interface ContextState {
  x: number
  y: number
  type: SelectionType | null
  id: string | null
}

interface LibraryDrop {
  kind: 'light' | 'object' | 'material'
  lightKind?: string
  objectKind?: ObjectKind
  material?: Material
}

const TOOL_META: { id: 'select' | 'distance' | 'probe' | 'angle'; label: string; key: string; icon: typeof MousePointer2 }[] = [
  { id: 'select', label: 'Select & transform', key: 'V', icon: MousePointer2 },
  { id: 'distance', label: 'Distance measurement', key: 'M', icon: Ruler },
  { id: 'probe', label: 'Irradiance probe', key: 'P', icon: Crosshair },
  { id: 'angle', label: 'Angle measurement', key: 'A', icon: Triangle },
]

const HANDLE_CURSOR: Record<HandleKind, string> = {
  rotate: 'grab',
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  e: 'ew-resize',
  n: 'ns-resize',
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

export function CanvasStage() {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const dragRef = useRef<DragMode | null>(null)
  const [size, setSize] = useState<CanvasSize>({ width: 0, height: 0 })
  const [overlay, setOverlay] = useState<CanvasOverlay>({
    cursor: null,
    hover: null,
    distance: null,
    angle: null,
  })
  const [context, setContext] = useState<ContextState | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [screenshotConfirm, setScreenshotConfirm] = useState(false)
  const fitted = useRef(false)

  const scene = useStore((s) => s.scene)
  const settings = useStore((s) => s.settings)
  const camera = useStore((s) => s.camera)
  const trace = useStore((s) => s.trace)
  const summary = useStore((s) => s.summary)
  const selectedType = useStore((s) => s.selectedType)
  const selectedId = useStore((s) => s.selectedId)
  const time = useStore((s) => s.time)
  const tool = useStore((s) => s.tool)
  const setViewport = useStore((s) => s.setViewport)
  const setCamera = useStore((s) => s.setCamera)
  const select = useStore((s) => s.select)
  const clearSelection = useStore((s) => s.clearSelection)
  const setTool = useStore((s) => s.setTool)
  const updateLight = useStore((s) => s.updateLight)
  const updateObject = useStore((s) => s.updateObject)
  const updateProbe = useStore((s) => s.updateProbe)
  const addLight = useStore((s) => s.addLight)
  const addObject = useStore((s) => s.addObject)
  const addProbe = useStore((s) => s.addProbe)
  const duplicateSelected = useStore((s) => s.duplicateSelected)
  const removeSelected = useStore((s) => s.removeSelected)
  const toggleSelectedLock = useStore((s) => s.toggleSelectedLock)
  const toggleSelectedVisible = useStore((s) => s.toggleSelectedVisible)
  const fitView = useStore((s) => s.fitView)
  const toast = useStore((s) => s.toast)
  const setGuideOpen = useStore((s) => s.setGuideOpen)
  const setDragging = useStore((s) => s.setDragging)

  const dpr = Math.min(2, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1)

  /* Resize observer ------------------------------------------------- */
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = () => {
      const rect = el.getBoundingClientRect()
      const width = Math.max(1, Math.floor(rect.width))
      const height = Math.max(1, Math.floor(rect.height))
      setSize({ width, height })
      setViewport(width, height)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [setViewport])

  useEffect(() => {
    if (!size.width || !size.height || fitted.current) return
    fitted.current = true
    const id = window.setTimeout(() => useStore.getState().fitView(), 30)
    return () => window.clearTimeout(id)
  }, [size.width, size.height])

  const displayOverlay = useMemo<CanvasOverlay>(
    () => ({
      ...overlay,
      hover: tool === 'select' ? overlay.hover : null,
      distance: tool === 'distance' ? overlay.distance : null,
      angle: tool === 'angle' ? overlay.angle : null,
    }),
    [overlay, tool],
  )

  /* Draw ------------------------------------------------------------ */
  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || !size.width || !size.height) return
    const pw = Math.max(1, Math.round(size.width * dpr))
    const ph = Math.max(1, Math.round(size.height * dpr))
    if (canvas.width !== pw) canvas.width = pw
    if (canvas.height !== ph) canvas.height = ph
    drawScene({
      ctx,
      dpr,
      width: size.width,
      height: size.height,
      camera,
      scene,
      settings,
      trace,
      summary,
      selectedType,
      selectedId,
      overlay: displayOverlay,
      time,
    })
  }, [
    size.width,
    size.height,
    dpr,
    camera,
    scene,
    settings,
    trace,
    summary,
    selectedType,
    selectedId,
    displayOverlay,
    time,
  ])

  /* FPS sampler + play clock ---------------------------------------- */
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let frames = 0
    let fpsAt = last
    let pushedAt = last
    const loop = (now: number) => {
      frames++
      if (now - fpsAt > 600) {
        useStore.getState().setFps(Math.round((frames * 1000) / (now - fpsAt)))
        frames = 0
        fpsAt = now
      }
      const state = useStore.getState()
      if (state.playing) {
        const dt = Math.min(0.08, (now - last) / 1000)
        if (now - pushedAt > 44) {
          state.setTime(state.time + Math.max(0.02, (now - pushedAt) / 1000))
          pushedAt = now
        }
        void dt
      } else {
        pushedAt = now
      }
      last = now
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  /* Wheel zoom (non-passive) ---------------------------------------- */
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = canvas.getBoundingClientRect()
      const factor = Math.exp(-e.deltaY * 0.0014)
      useStore.getState().zoomAt(factor, { x: e.clientX - rect.left, y: e.clientY - rect.top })
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onWheel)
  }, [])

  /* Open-project bridge --------------------------------------------- */
  useEffect(() => {
    const onOpen = () => fileRef.current?.click()
    window.addEventListener('lightsim:open-project', onOpen)
    return () => window.removeEventListener('lightsim:open-project', onOpen)
  }, [])

  useEffect(() => {
    if (!screenshotConfirm) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setScreenshotConfirm(false)
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [screenshotConfirm])

  const exportScreenshot = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.toBlob((blob) => {
      if (!blob) {
        useStore.getState().toast('Screenshot could not be encoded', 'warn')
        return
      }
      const state = useStore.getState()
      const safe = state.scene.name.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '') || 'scene'
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${safe}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`
      link.click()
      URL.revokeObjectURL(url)
      state.toast('Screenshot exported at full canvas resolution', 'success')
    }, 'image/png')
  }

  /* Close context menu ---------------------------------------------- */
  useEffect(() => {
    if (!context) return
    const close = () => setContext(null)
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContext(null)
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', key)
    }
  }, [context])

  /* Tool changes hide incompatible measurement overlays instead of
     clearing the state inside an effect. */

  const screenPoint = useCallback((e: { clientX: number; clientY: number }): Vec2 => {
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return { x: 0, y: 0 }
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }, [])

  const worldPoint = useCallback(
    (sp: Vec2): Vec2 => {
      const state = useStore.getState()
      return toWorld(sp, {
        width: size.width || state.viewport.width,
        height: size.height || state.viewport.height,
        camera: state.camera,
      })
    },
    [size.width, size.height],
  )

  const updateCursorFor = useCallback((sp: Vec2, world: Vec2) => {
    const state = useStore.getState()
    const viewNow = {
      width: size.width || state.viewport.width,
      height: size.height || state.viewport.height,
      camera: state.camera,
    }
    const frame = selectionFrame(state.scene, state.selectedType, state.selectedId, viewNow)
    const handle = frame ? hitHandle(frame, sp) : null
    const hit = pickAt(state.scene, world, viewNow)
    const cursor = handle ? HANDLE_CURSOR[handle] : hit ? 'pointer' : 'default'
    const canvas = canvasRef.current
    if (canvas) canvas.style.cursor = cursor
    setOverlay((prev) => {
      const sameHover = prev.hover?.type === hit?.type && prev.hover?.id === hit?.id
      if (sameHover && prev.cursor && Math.abs(prev.cursor.x - world.x) < 0.01 && Math.abs(prev.cursor.y - world.y) < 0.01) {
        return prev
      }
      return { ...prev, cursor: world, hover: hit ? { type: hit.type, id: hit.id } : null }
    })
  }, [size.width, size.height])

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button === 2) return
    const sp = screenPoint(e)
    const wp = worldPoint(sp)
    const state = useStore.getState()
    setContext(null)
    try {
      canvasRef.current?.setPointerCapture(e.pointerId)
    } catch {
      /* synthetic events and already-released pointers have no active capture */
    }

    if (e.button === 1) {
      dragRef.current = { mode: 'pan', startScreen: sp, camera: { x: state.camera.x, y: state.camera.y } }
      if (canvasRef.current) canvasRef.current.style.cursor = 'grabbing'
      e.preventDefault()
      return
    }

    if (state.tool === 'probe') {
      addProbe(wp)
      toast(`Probe added at ${wp.x.toFixed(0)}, ${wp.y.toFixed(0)} mm`, 'info')
      return
    }

    if (state.tool === 'distance') {
      setOverlay((prev) => {
        if (!prev.distance || prev.distance.b) return { ...prev, distance: { a: wp, b: null } }
        return { ...prev, distance: { ...prev.distance, b: wp } }
      })
      return
    }

    if (state.tool === 'angle') {
      setOverlay((prev) => {
        const points = prev.angle?.points ?? []
        if (points.length >= 3) return { ...prev, angle: { points: [wp] } }
        const next = [...points, wp]
        if (next.length === 3) {
          const a = { x: next[0].x - next[1].x, y: next[0].y - next[1].y }
          const b = { x: next[2].x - next[1].x, y: next[2].y - next[1].y }
          let deg = ((Math.atan2(b.y, b.x) - Math.atan2(a.y, a.x)) * 180) / Math.PI
          while (deg < 0) deg += 360
          if (deg > 180) deg = 360 - deg
          toast(`Measured angle: ${deg.toFixed(2)}°`, 'success')
        }
        return { ...prev, angle: { points: next } }
      })
      return
    }

    const viewNow = { width: size.width, height: size.height, camera: state.camera }
    const frame = selectionFrame(state.scene, state.selectedType, state.selectedId, viewNow)
    const handle = frame ? hitHandle(frame, sp) : null
    if (frame && handle && state.selectedType && state.selectedId) {
      if (handle === 'rotate') {
        const startAngle = Math.atan2(sp.y - frame.cy, sp.x - frame.cx)
        const entity =
          state.selectedType === 'object'
            ? state.scene.objects.find((o) => o.id === state.selectedId)
            : state.selectedType === 'light'
              ? state.scene.lights.find((l) => l.id === state.selectedId)
              : undefined
        if (entity && ('locked' in entity ? !entity.locked : true)) {
          setDragging(true)
          dragRef.current = {
            mode: 'rotate',
            type: state.selectedType,
            id: state.selectedId,
            startAngle,
            originRotation: entity.rotation,
            center: { x: frame.cx, y: frame.cy },
            moved: false,
          }
        }
      } else {
        const obj = state.scene.objects.find((o) => o.id === state.selectedId)
        if (obj && !obj.locked) {
          setDragging(true)
          dragRef.current = {
            mode: 'resize',
            type: 'object',
            id: obj.id,
            handle,
            startScreen: sp,
            originWidth: obj.width,
            originHeight: obj.height,
            originRadius: obj.radius,
            moved: false,
          }
        }
      }
      if (canvasRef.current) canvasRef.current.style.cursor = handle === 'rotate' ? 'grabbing' : HANDLE_CURSOR[handle]
      return
    }

    const hit = pickAt(state.scene, wp, viewNow)
    if (hit) {
      select(hit.type, hit.id)
      const type = hit.type
      const entity =
        type === 'light'
          ? state.scene.lights.find((l) => l.id === hit.id)
          : type === 'object'
            ? state.scene.objects.find((o) => o.id === hit.id)
            : state.scene.probes.find((p) => p.id === hit.id)
      if (entity) {
        const locked = 'locked' in entity ? entity.locked : false
        const pos = 'position' in entity ? entity.position : { x: 0, y: 0 }
        if (!locked) {
          setDragging(true)
          dragRef.current = {
            mode: 'move',
            type,
            id: hit.id,
            startWorld: wp,
            origin: { x: pos.x, y: pos.y },
            moved: false,
          }
          if (canvasRef.current) canvasRef.current.style.cursor = 'move'
        }
      }
    } else {
      clearSelection()
      dragRef.current = { mode: 'pan', startScreen: sp, camera: { x: state.camera.x, y: state.camera.y } }
      if (canvasRef.current) canvasRef.current.style.cursor = 'grabbing'
    }
  }

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const sp = screenPoint(e)
    const wp = worldPoint(sp)
    const state = useStore.getState()
    const drag = dragRef.current

    if (!drag) {
      if (state.tool === 'select') updateCursorFor(sp, wp)
      else {
        setOverlay((prev) =>
          prev.cursor && Math.abs(prev.cursor.x - wp.x) < 0.01 && Math.abs(prev.cursor.y - wp.y) < 0.01
            ? prev
            : { ...prev, cursor: wp, hover: null },
        )
        if (canvasRef.current) canvasRef.current.style.cursor = 'crosshair'
      }
      return
    }

    if (drag.mode === 'pan') {
      const dx = (sp.x - drag.startScreen.x) / state.camera.zoom
      const dy = (sp.y - drag.startScreen.y) / state.camera.zoom
      setCamera({ x: drag.camera.x - dx, y: drag.camera.y + dy })
      setOverlay((prev) => ({ ...prev, cursor: wp }))
      return
    }

    setOverlay((prev) => ({ ...prev, cursor: wp }))
    const snap = state.settings.snapToGrid ? Math.max(1, state.settings.gridStep) : 0

    if (drag.mode === 'move') {
      let x = drag.origin.x + (wp.x - drag.startWorld.x)
      let y = drag.origin.y + (wp.y - drag.startWorld.y)
      if (snap) {
        x = Math.round(x / snap) * snap
        y = Math.round(y / snap) * snap
      }
      drag.moved = true
      if (drag.type === 'light') updateLight(drag.id, { position: { x, y } })
      else if (drag.type === 'object') updateObject(drag.id, { position: { x, y } })
      else updateProbe(drag.id, { position: { x, y } })
      return
    }

    if (drag.mode === 'resize') {
      const dx = (sp.x - drag.startScreen.x) / state.camera.zoom
      const dy = (sp.y - drag.startScreen.y) / state.camera.zoom
      let width = drag.originWidth
      let height = drag.originHeight
      if (drag.handle.includes('e')) width = drag.originWidth + dx * 2
      if (drag.handle.includes('w')) width = drag.originWidth - dx * 2
      if (drag.handle.includes('s')) height = drag.originHeight + dy * 2
      if (drag.handle.includes('n')) height = drag.originHeight - dy * 2
      width = clamp(width, 10, 4000)
      height = clamp(height, 6, 4000)
      if (e.shiftKey) {
        const ratio = drag.originWidth / Math.max(1, drag.originHeight)
        height = width / ratio
      }
      if (snap) {
        width = Math.max(1, Math.round(width / snap) * snap)
        height = Math.max(1, Math.round(height / snap) * snap)
      }
      const obj = state.scene.objects.find((o) => o.id === drag.id)
      if (!obj) return
      const patch: { width: number; height: number; radius?: number } = { width, height }
      if (obj.kind === 'glass-sphere' || obj.kind === 'opaque-disc') {
        const delta = ((width - drag.originWidth) + (height - drag.originHeight)) / 4
        patch.radius = clamp(drag.originRadius + delta, 5, 1200)
      }
      drag.moved = true
      updateObject(drag.id, patch)
      return
    }

    if (drag.mode === 'rotate') {
      const now = Math.atan2(sp.y - drag.center.y, sp.x - drag.center.x)
      let rotation = drag.originRotation - ((now - drag.startAngle) * 180) / Math.PI
      if (e.shiftKey) rotation = Math.round(rotation / 15) * 15
      rotation = ((rotation % 360) + 360) % 360
      drag.moved = true
      if (drag.type === 'light') updateLight(drag.id, { rotation })
      else if (drag.type === 'object') updateObject(drag.id, { rotation })
    }
  }

  const finishDrag = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current
    if (drag) {
      dragRef.current = null
      setDragging(false)
      const state = useStore.getState()
      const sp = screenPoint(e)
      const wp = worldPoint(sp)
      if (state.tool === 'select') updateCursorFor(sp, wp)
      else if (canvasRef.current) canvasRef.current.style.cursor = 'crosshair'
    }
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId)
    } catch {
      /* pointer capture may already be released */
    }
  }

  const onPointerLeave = () => {
    if (dragRef.current) return
    setOverlay((prev) => ({ ...prev, cursor: null, hover: null }))
  }

  const onContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault()
    const sp = screenPoint(e)
    const wp = worldPoint(sp)
    const state = useStore.getState()
    const hit = pickAt(state.scene, wp, {
      width: size.width,
      height: size.height,
      camera: state.camera,
    })
    if (hit) select(hit.type, hit.id)
    const maxX = Math.max(8, size.width - 202)
    const maxY = Math.max(8, size.height - 240)
    setContext({
      x: clamp(sp.x, 8, maxX),
      y: clamp(sp.y, 8, maxY),
      type: hit?.type ?? null,
      id: hit?.id ?? null,
    })
  }

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragOver(false)
    const raw = e.dataTransfer.getData('application/x-lightsim')
    if (!raw) return
    let payload: LibraryDrop
    try {
      payload = JSON.parse(raw) as LibraryDrop
    } catch {
      return
    }
    const sp = screenPoint(e)
    const wp = worldPoint(sp)
    if (payload.kind === 'light' && payload.lightKind) {
      addLight(payload.lightKind as LightKind, wp)
      toast(`Light added at ${wp.x.toFixed(0)}, ${wp.y.toFixed(0)} mm`, 'success')
    } else if (payload.kind === 'object' && payload.objectKind) {
      addObject(payload.objectKind, wp)
      toast(`${payload.objectKind.replace(/-/g, ' ')} added`, 'success')
    } else if (payload.kind === 'material' && payload.material) {
      addObject('glass-block', wp)
      const created = useStore.getState()
      if (created.selectedId) {
        updateObject(created.selectedId, {
          material: payload.material,
          name: `${payload.material.name} block`,
        })
      }
      toast(`${payload.material.name} block added`, 'success')
    }
  }

  const focusEntity = () => {
    if (!context?.type || !context.id) {
      fitView()
      return
    }
    const state = useStore.getState()
    let target: Vec2 | null = null
    if (context.type === 'light') {
      target = state.scene.lights.find((l) => l.id === context.id)?.position ?? null
    } else if (context.type === 'probe') {
      target = state.scene.probes.find((p) => p.id === context.id)?.position ?? null
    } else {
      const co = getCompiledScene(state.scene).objects.find((o) => o.object.id === context.id)
      if (co) target = { x: co.center.x, y: co.center.y }
    }
    if (target) setCamera({ x: target.x, y: target.y, zoom: Math.max(0.9, state.camera.zoom) })
    setContext(null)
  }

  const copyPosition = async () => {
    if (!context?.type || !context.id) return
    const state = useStore.getState()
    let p: Vec2 | undefined
    if (context.type === 'light') p = state.scene.lights.find((l) => l.id === context.id)?.position
    else if (context.type === 'probe') p = state.scene.probes.find((pr) => pr.id === context.id)?.position
    else p = state.scene.objects.find((o) => o.id === context.id)?.position
    if (p) {
      try {
        await navigator.clipboard.writeText(`${p.x.toFixed(3)}, ${p.y.toFixed(3)} mm`)
        toast('Position copied to clipboard', 'success')
      } catch {
        toast(`Position: ${p.x.toFixed(2)}, ${p.y.toFixed(2)} mm`, 'info')
      }
    }
    setContext(null)
  }

  const selectedMenuObject =
    context?.type === 'object' && context.id ? scene.objects.find((o) => o.id === context.id) : null
  const zoomPct = Math.round(camera.zoom * 100)

  return (
    <div
      ref={wrapRef}
      className={`canvas-stage tool-${tool}`}
      onDragOver={(e) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
      style={dragOver ? { boxShadow: 'inset 0 0 0 1px rgba(211, 160, 84, 0.55)' } : undefined}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onPointerLeave={onPointerLeave}
        onContextMenu={onContextMenu}
        aria-label="Optical simulation workspace"
      />

      <div className="canvas-hud canvas-top-left">
        <div className="canvas-tools">
          {TOOL_META.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.id}
                type="button"
                className={`canvas-tool${tool === item.id ? ' is-active' : ''}`}
                onClick={() => setTool(item.id)}
                title={`${item.label} (${item.key})`}
                aria-label={item.label}
              >
                <Icon size={13} />
              </button>
            )
          })}
        </div>
      </div>

      <div className="canvas-hud canvas-top-right">
        <button
          type="button"
          className={`hud-btn${settingsOpen ? ' is-active' : ''}`}
          title="Simulation & rendering settings"
          aria-label="Simulation & rendering settings"
          aria-expanded={settingsOpen}
          onClick={() => setSettingsOpen((open) => !open)}
        >
          <SlidersHorizontal size={12} />
        </button>
        <button
          type="button"
          className={`hud-btn${settings.showHeatmap ? ' is-active' : ''}`}
          title="Toggle irradiance heatmap (H)"
          onClick={() => useStore.getState().setSettings({ showHeatmap: !settings.showHeatmap })}
        >
          <Flame size={12} />
        </button>
        <button
          type="button"
          className={`hud-btn${settings.showRays ? ' is-active' : ''}`}
          title="Toggle all light rays"
          onClick={() => useStore.getState().setSettings({ showRays: !settings.showRays })}
        >
          <Eye size={12} />
        </button>
        <button type="button" className="hud-btn" title="Open experiment guide" onClick={() => setGuideOpen(true)}>
          <BookOpen size={12} />
        </button>
      </div>

      <div className="canvas-hud canvas-bottom-left">
        <div className="hud-chip" style={{ fontFamily: 'var(--font-mono)' }} title="Cursor coordinates">
          <span style={{ color: 'var(--text-4)' }}>X</span>
          <strong>{overlay.cursor ? overlay.cursor.x.toFixed(1) : '—'}</strong>
          <span style={{ color: 'var(--text-4)' }}>Y</span>
          <strong>{overlay.cursor ? overlay.cursor.y.toFixed(1) : '—'}</strong>
          <span style={{ color: 'var(--text-4)' }}>mm</span>
        </div>
      </div>

      <div className="canvas-hud canvas-bottom-right">
        <button
          type="button"
          className="hud-chip hud-chip-button"
          title="Grid spacing — open settings"
          onClick={() => setSettingsOpen(true)}
        >
          {settings.gridStep} mm
        </button>
        <button type="button" className="hud-btn" title="Fit scene to view (F)" onClick={fitView}>
          <Maximize2 size={12} />
        </button>
        <button
          type="button"
          className="hud-btn"
          title="Export PNG screenshot"
          onClick={() => setScreenshotConfirm(true)}
        >
          <Camera size={12} />
        </button>
        <span className="zoom-value">{zoomPct}%</span>
      </div>

      <SettingsPanel open={settingsOpen} onClose={() => setSettingsOpen(false)} />

      {screenshotConfirm ? (
        <div className="modal-backdrop" onClick={() => setScreenshotConfirm(false)}>
          <div className="modal modal-confirm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <div className="eyebrow">Canvas export</div>
                <h2>Export screenshot?</h2>
                <p>The current optical bench will be saved as a PNG at full canvas resolution.</p>
              </div>
              <button type="button" className="modal-close" onClick={() => setScreenshotConfirm(false)} aria-label="Cancel export">
                <span aria-hidden="true">×</span>
              </button>
            </div>
            <div className="modal-body modal-confirm-body">
              <div className="confirm-file">
                {(scene.name.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '') || 'scene')}.png
              </div>
              <div className="btn-row">
                <button type="button" className="btn" onClick={() => setScreenshotConfirm(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setScreenshotConfirm(false)
                    exportScreenshot()
                  }}
                >
                  <Camera size={12} /> Export PNG
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {!scene.lights.length && !scene.objects.length ? (
        <div className="empty-canvas">
          <div className="empty-canvas-card">
            <h3>Empty optical bench</h3>
            <p>Drag a light or component from the library, or open the experiment guide for a worked setup.</p>
          </div>
        </div>
      ) : null}

      {context ? (
        <div
          className="context-menu"
          style={{ left: context.x, top: context.y }}
          onPointerDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div className="context-menu-label">
            {context.type ? (selectedType === 'light' ? 'Light source' : selectedType === 'object' ? 'Optical component' : 'Probe') : 'Workspace'}
          </div>
          {context.type ? (
            <>
              <button type="button" className="context-item" onClick={() => { duplicateSelected(); setContext(null) }}>
                <Copy size={11} /> Duplicate <span className="ctx-key">⌘D</span>
              </button>
              <button type="button" className="context-item" onClick={() => { focusEntity() }}>
                <Focus size={11} /> Focus in view
              </button>
              <button type="button" className="context-item" onClick={() => { void copyPosition() }}>
                <Crosshair size={11} /> Copy position
              </button>
              {selectedMenuObject ? (
                <>
                  <div className="context-sep" />
                  <button type="button" className="context-item" onClick={() => { toggleSelectedLock(); setContext(null) }}>
                    {selectedMenuObject.locked ? <Unlock size={11} /> : <Lock size={11} />}
                    {selectedMenuObject.locked ? 'Unlock object' : 'Lock object'}
                  </button>
                  <button type="button" className="context-item" onClick={() => { toggleSelectedVisible(); setContext(null) }}>
                    {selectedMenuObject.visible ? <EyeOff size={11} /> : <Eye size={11} />}
                    {selectedMenuObject.visible ? 'Hide object' : 'Show object'}
                  </button>
                </>
              ) : null}
              <div className="context-sep" />
              <button type="button" className="context-item danger" onClick={() => { removeSelected(); setContext(null) }}>
                <Trash2 size={11} /> Delete <span className="ctx-key">Del</span>
              </button>
            </>
          ) : (
            <>
              <button type="button" className="context-item" onClick={() => { addLight('point', worldPoint({ x: context.x, y: context.y })); setContext(null) }}>
                <ScanLine size={11} /> Add point light here
              </button>
              <button type="button" className="context-item" onClick={() => { addObject('screen', worldPoint({ x: context.x, y: context.y })); setContext(null) }}>
                <MousePointer2 size={11} /> Add detector screen
              </button>
              <button type="button" className="context-item" onClick={() => { addProbe(worldPoint({ x: context.x, y: context.y })); setContext(null) }}>
                <Crosshair size={11} /> Add probe here
              </button>
              <div className="context-sep" />
              <button type="button" className="context-item" onClick={() => { fitView(); setContext(null) }}>
                <Maximize2 size={11} /> Fit scene
              </button>
            </>
          )}
        </div>
      ) : null}

      <input
        ref={fileRef}
        id="project-file"
        name="projectFile"
        type="file"
        accept=".json,.lightsim,application/json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (!file) return
          const reader = new FileReader()
          reader.onload = () => {
            const ok = useStore.getState().importProject(String(reader.result ?? ''))
            if (ok) window.setTimeout(() => useStore.getState().fitView(), 40)
          }
          reader.readAsText(file)
          e.target.value = ''
        }}
      />
    </div>
  )
}
