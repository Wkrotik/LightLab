import { lazy, Suspense, useEffect } from 'react'
import { TopBar } from './components/TopBar'
import { LeftSidebar } from './components/LeftSidebar'
import { RightSidebar } from './components/RightSidebar'
import { BottomPanel } from './components/BottomPanel'
import { CanvasStage } from './components/CanvasStage'
import { GuideModal, ShortcutsModal, Toasts } from './components/Modals'
import { useStore } from './store/useStore'

const ThreeStudio = lazy(() =>
  import('./components/ThreeStudio').then((module) => ({ default: module.ThreeStudio })),
)

function App() {
  const mode = useStore((s) => s.mode)
  const leftOpen = useStore((s) => s.leftOpen)
  const rightOpen = useStore((s) => s.rightOpen)
  const bottomOpen = useStore((s) => s.bottomOpen)
  const scene = useStore((s) => s.scene)
  const settings = useStore((s) => s.settings)

  useEffect(() => {
    const id = window.setTimeout(() => useStore.getState().runSimulation(), 38)
    return () => window.clearTimeout(id)
  }, [scene, settings])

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
        case '1':
          state.setMode('2d')
          break
        case '2':
          state.setMode('3d')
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

  return (
    <div className="app-shell">
      <TopBar />
      <main className={gridClass}>
        {leftOpen ? <LeftSidebar /> : null}
        <div className="studio-center">
          {mode === '2d' ? (
            <CanvasStage />
          ) : (
            <Suspense
              fallback={
                <div className="three-wrap three-loading">
                  <div className="three-badge">
                    <span className="three-dot" /> INITIALISING 3D STUDIO
                  </div>
                </div>
              }
            >
              <ThreeStudio />
            </Suspense>
          )}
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
