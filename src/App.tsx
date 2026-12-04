import { useEffect, useRef, type CSSProperties } from 'react'
import { TopBar } from './components/TopBar'
import { LeftSidebar } from './components/LeftSidebar'
import { RightSidebar } from './components/RightSidebar'
import { BottomPanel } from './components/BottomPanel'
import { CanvasStage } from './components/CanvasStage'
import { GuideModal, ShortcutsModal, Toasts } from './components/Modals'
import { useStore } from './store/useStore'

function App() {
  const leftOpen = useStore((s) => s.leftOpen)
  const rightOpen = useStore((s) => s.rightOpen)
  const bottomOpen = useStore((s) => s.bottomOpen)
  const scene = useStore((s) => s.scene)
  const liveDrag = useStore((s) => s.settings.liveDrag)
  const quality = useStore((s) => s.settings.quality)
  const spectralSamples = useStore((s) => s.settings.spectralSamples)
  const maxBounces = useStore((s) => s.settings.maxBounces)
  const showHeatmap = useStore((s) => s.settings.showHeatmap)
  const showWaveOptics = useStore((s) => s.settings.showWaveOptics)
  const dragging = useStore((s) => s.dragging)
  const leftWidth = useStore((s) => s.leftWidth)
  const rightWidth = useStore((s) => s.rightWidth)
  const bottomHeight = useStore((s) => s.bottomHeight)
  const timerRef = useRef<number | null>(null)
  const lastRunRef = useRef(0)
  const wasDragging = useRef(false)

  /* Only these settings change the optical result. Exposure, grid, labels and
     other display options must redraw the canvas without retracing. */
  const traceKey = `${quality}:${spectralSamples}:${maxBounces}:${showHeatmap}:${showWaveOptics}`

  /*
   * Debounce ordinary edits, but throttle continuous drags. A plain debounce
   * never fires while the pointer is moving because every update resets it.
   */
  useEffect(() => {
    const justEnded = wasDragging.current && !dragging
    wasDragging.current = dragging

    if (!scene.lights.length && !scene.objects.length) {
      const state = useStore.getState()
      if (state.trace || state.summary) {
        useStore.setState({ trace: null, summary: null, lastTraceMs: 0 })
      }
      return
    }
    if (dragging && !liveDrag) {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      timerRef.current = null
      return
    }

    const run = () => {
      timerRef.current = null
      lastRunRef.current = performance.now()
      useStore.getState().runSimulation()
    }

    if (dragging) {
      /* Keep one timer alive rather than restarting it on every pointer move. */
      if (timerRef.current !== null) return
      const wait = Math.max(16, 45 - (performance.now() - lastRunRef.current))
      timerRef.current = window.setTimeout(run, wait)
      return
    }

    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(run, justEnded ? 0 : 38)
  }, [scene, traceKey, dragging, liveDrag])

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    },
    [],
  )

  useEffect(() => {
    const compactLeft = window.matchMedia('(max-width: 1120px)')
    const compactRight = window.matchMedia('(max-width: 860px)')
    const collapse = () => {
      if (compactLeft.matches) useStore.setState({ leftOpen: false })
      if (compactRight.matches) useStore.setState({ rightOpen: false })
    }
    compactLeft.addEventListener('change', collapse)
    compactRight.addEventListener('change', collapse)
    return () => {
      compactLeft.removeEventListener('change', collapse)
      compactRight.removeEventListener('change', collapse)
    }
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const state = useStore.getState()
      const target = event.target as HTMLElement | null
      const typing = !!target?.closest('input, textarea, select, [contenteditable="true"]')
      const mod = event.metaKey || event.ctrlKey

      if (event.key === 'Escape') {
        if (state.guideOpen) state.setGuideOpen(false)
        else if (state.shortcutsOpen) state.setShortcutsOpen(false)
        else state.clearSelection()
        return
      }
      if (state.guideOpen || state.shortcutsOpen) return
      if (typing) return

      if (mod) {
        const key = event.key.toLowerCase()
        if (key === 'z') {
          event.preventDefault()
          if (event.shiftKey) state.redo()
          else state.undo()
          return
        }
        if (key === 'y') {
          event.preventDefault()
          state.redo()
          return
        }
        if (key === 'd') {
          event.preventDefault()
          state.duplicateSelected()
          return
        }
        if (key === 's') {
          event.preventDefault()
          state.saveProject()
          return
        }
        if (key === 'n') {
          event.preventDefault()
          state.newScene()
          return
        }
        if (key === 'o') {
          event.preventDefault()
          window.dispatchEvent(new CustomEvent('lightsim:open-project'))
          return
        }
        if (key === '0') {
          event.preventDefault()
          state.fitView()
          return
        }
        return
      }

      switch (event.key.toLowerCase()) {
        case ' ':
          event.preventDefault()
          state.togglePlaying()
          break
        case 'v':
          state.setTool('select')
          break
        case 'm':
          state.setTool('distance')
          break
        case 'p':
          state.setTool('probe')
          break
        case 'a':
          state.setTool('angle')
          break
        case 'f':
          state.fitView()
          break
        case 'g':
          state.setSettings({ showGrid: !state.settings.showGrid })
          break
        case 'h':
          state.setSettings({ showHeatmap: !state.settings.showHeatmap })
          break
        case 'r':
          state.setTime(0)
          state.runSimulation()
          break
        case 'delete':
        case 'backspace':
          event.preventDefault()
          state.removeSelected()
          break
        case '?':
          state.setShortcutsOpen(true)
          break
        case 'arrowleft':
        case 'arrowright':
        case 'arrowup':
        case 'arrowdown': {
          if (!state.selectedId) break
          event.preventDefault()
          const step = state.settings.gridStep * (event.shiftKey ? 10 : 1)
          const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
          const dy = event.key === 'ArrowDown' ? -step : event.key === 'ArrowUp' ? step : 0
          state.moveBy(dx, dy)
          break
        }
        default:
          break
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const gridClass = [
    'studio-grid',
    bottomOpen ? 'with-bottom' : 'bottom-closed',
    !leftOpen ? 'left-closed' : '',
    !rightOpen ? 'right-closed' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const gridStyle = {
    '--left-w': `${leftWidth}px`,
    '--right-w': `${rightWidth}px`,
    '--bottom-h': `${bottomHeight}px`,
  } as CSSProperties

  return (
    <div className="app-shell">
      <TopBar />
      <main className={gridClass} style={gridStyle}>
        {leftOpen ? <LeftSidebar /> : null}
        <div className="studio-center">
          <CanvasStage />
        </div>
        {rightOpen ? <RightSidebar /> : null}
        {bottomOpen ? <BottomPanel /> : null}
      </main>
      <GuideModal />
      <ShortcutsModal />
      <Toasts />
    </div>
  )
}

export default App
