import {
  Box,
  Camera,
  CircleHelp,
  FilePlus2,
  FolderOpen,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Save,
  Square,
  Undo2,
  PanelBottom,
  PanelLeft,
  PanelRight,
} from 'lucide-react'
import { useStore } from '../store/useStore'
import { EXPERIMENTS } from '../engine/experiments'

export function TopBar() {
  const scene = useStore((s) => s.scene)
  const mode = useStore((s) => s.mode)
  const playing = useStore((s) => s.playing)
  const experimentId = useStore((s) => s.experimentId)
  const past = useStore((s) => s.past.length)
  const future = useStore((s) => s.future.length)
  const leftOpen = useStore((s) => s.leftOpen)
  const rightOpen = useStore((s) => s.rightOpen)
  const bottomOpen = useStore((s) => s.bottomOpen)
  const setProjectName = useStore((s) => s.setProjectName)
  const newScene = useStore((s) => s.newScene)
  const saveProject = useStore((s) => s.saveProject)
  const undo = useStore((s) => s.undo)
  const redo = useStore((s) => s.redo)
  const setMode = useStore((s) => s.setMode)
  const togglePlaying = useStore((s) => s.togglePlaying)
  const setTime = useStore((s) => s.setTime)
  const runSimulation = useStore((s) => s.runSimulation)
  const setGuideOpen = useStore((s) => s.setGuideOpen)
  const setShortcutsOpen = useStore((s) => s.setShortcutsOpen)
  const toggleLeft = useStore((s) => s.toggleLeft)
  const toggleRight = useStore((s) => s.toggleRight)
  const toggleBottom = useStore((s) => s.toggleBottom)

  const experiment = EXPERIMENTS.find((e) => e.id === experimentId)

  const openProject = () => window.dispatchEvent(new CustomEvent('lightsim:open-project'))
  const screenshot = () => window.dispatchEvent(new CustomEvent('lightsim:screenshot'))

  const resetSimulation = () => {
    setTime(0)
    runSimulation()
    useStore.getState().toast('Simulation state reset', 'info')
  }

  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          <svg width="17" height="17" viewBox="0 0 20 20" fill="none">
            <path d="M10 2.4 18 17H2L10 2.4Z" stroke="#d3a054" strokeWidth="1.1" strokeLinejoin="round" />
            <path d="M3.4 11.4h13" stroke="#9aa1a8" strokeWidth="0.7" opacity="0.55" />
            <path d="M5.6 13.6 1.3 10.4M12.7 12.1l6-3.8M14.1 15.2l4.3-1.4" strokeWidth="1" strokeLinecap="round" />
            <path d="M5.6 13.6 1.3 10.4" stroke="#ff7b93" />
            <path d="M12.7 12.1l6-3.8" stroke="#5bf0a5" />
            <path d="M14.1 15.2l4.3-1.4" stroke="#aab4be" />
          </svg>
        </div>
        <div className="brand-copy">
          <div className="brand-name">
            LIGHT<span>LAB</span>
          </div>
          <div className="brand-sub">optical simulation studio</div>
        </div>
      </div>

      <div className="tb-project">
        <input
          id="project-name"
          name="projectName"
          className="tb-project-name"
          value={scene.name}
          onChange={(e) => setProjectName(e.target.value)}
          aria-label="Project name"
          spellCheck={false}
        />
        <div className="tb-saved" title="The working project is autosaved to this browser">
          AUTOSAVED
        </div>
      </div>

      {experiment ? (
        <button
          type="button"
          className="tb-btn"
          style={{ maxWidth: 180, overflow: 'hidden' }}
          onClick={() => setGuideOpen(true)}
          title="Open the experiment guide"
        >
          <span
            style={{
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              fontSize: 9.5,
              color: 'var(--text-3)',
            }}
          >
            {experiment.title}
          </span>
        </button>
      ) : null}

      <div className="tb-spacer" />

      <div className="tb-group">
        <button className="tb-btn icon-only" type="button" onClick={newScene} title="New scene (Ctrl+N)">
          <FilePlus2 size={13} />
        </button>
        <button className="tb-btn icon-only" type="button" onClick={openProject} title="Open project (Ctrl+O)">
          <FolderOpen size={13} />
        </button>
        <button className="tb-btn icon-only" type="button" onClick={saveProject} title="Save project (Ctrl+S)">
          <Save size={13} />
        </button>
      </div>

      <div className="tb-divider" />

      <div className="tb-group">
        <button
          className="tb-btn icon-only"
          type="button"
          onClick={undo}
          disabled={!past}
          title="Undo (Ctrl+Z)"
        >
          <Undo2 size={13} />
        </button>
        <button
          className="tb-btn icon-only"
          type="button"
          onClick={redo}
          disabled={!future}
          title="Redo (Ctrl+Shift+Z)"
        >
          <Redo2 size={13} />
        </button>
      </div>

      <div className="tb-divider" />

      <div className="tb-mode" role="group" aria-label="Simulation mode">
        <button
          type="button"
          className={mode === '2d' ? 'is-active' : ''}
          onClick={() => setMode('2d')}
          title="2D optical plane"
        >
          <Square size={10} /> 2D
        </button>
        <button
          type="button"
          className={mode === '3d' ? 'is-active' : ''}
          onClick={() => setMode('3d')}
          title="3D studio view"
        >
          <Box size={11} /> 3D
        </button>
      </div>

      <div className="tb-group">
        <button
          className={`tb-btn${playing ? ' is-active' : ''}`}
          type="button"
          onClick={togglePlaying}
          title="Play / pause (Space)"
        >
          {playing ? <Pause size={12} /> : <Play size={12} />}
          <span>{playing ? 'PAUSE' : 'PLAY'}</span>
        </button>
        <button className="tb-btn icon-only" type="button" onClick={resetSimulation} title="Reset simulation (R)">
          <RotateCcw size={12} />
        </button>
      </div>

      <div className="tb-divider" />

      <div className="tb-group">
        <button className="tb-btn icon-only" type="button" onClick={screenshot} title="Export screenshot">
          <Camera size={13} />
        </button>
        <button
          className={`tb-btn icon-only${leftOpen ? ' is-active' : ''}`}
          type="button"
          onClick={toggleLeft}
          title="Toggle library panel"
        >
          <PanelLeft size={13} />
        </button>
        <button
          className={`tb-btn icon-only${bottomOpen ? ' is-active' : ''}`}
          type="button"
          onClick={toggleBottom}
          title="Toggle measurement panel"
        >
          <PanelBottom size={13} />
        </button>
        <button
          className={`tb-btn icon-only${rightOpen ? ' is-active' : ''}`}
          type="button"
          onClick={toggleRight}
          title="Toggle inspector panel"
        >
          <PanelRight size={13} />
        </button>
      </div>

      <div className="tb-group">
        <button
          className="tb-btn icon-only"
          type="button"
          title="Keyboard shortcuts (?)"
          onClick={() => setShortcutsOpen(true)}
        >
          <CircleHelp size={13} />
        </button>
      </div>
    </header>
  )
}
