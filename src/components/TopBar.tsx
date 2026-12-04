import {
  CircleHelp,
  FilePlus2,
  FolderOpen,
  Redo2,
  Save,
  Undo2,
  PanelBottom,
  PanelLeft,
  PanelRight,
} from 'lucide-react'
import { useStore } from '../store/useStore'

export function TopBar() {
  const past = useStore((s) => s.past.length)
  const future = useStore((s) => s.future.length)
  const leftOpen = useStore((s) => s.leftOpen)
  const rightOpen = useStore((s) => s.rightOpen)
  const bottomOpen = useStore((s) => s.bottomOpen)
  const newScene = useStore((s) => s.newScene)
  const saveProject = useStore((s) => s.saveProject)
  const undo = useStore((s) => s.undo)
  const redo = useStore((s) => s.redo)
  const setShortcutsOpen = useStore((s) => s.setShortcutsOpen)
  const toggleLeft = useStore((s) => s.toggleLeft)
  const toggleRight = useStore((s) => s.toggleRight)
  const toggleBottom = useStore((s) => s.toggleBottom)

  const openProject = () => window.dispatchEvent(new CustomEvent('lightsim:open-project'))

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

      <div className="tb-group">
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
