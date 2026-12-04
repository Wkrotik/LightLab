import { useState } from 'react'
import { ArrowUpRight, X } from 'lucide-react'
import { EXPERIMENTS } from '../engine/experiments'
import { useStore } from '../store/useStore'

const SHORTCUTS: Array<[string, string]> = [
  ['V', 'Select tool'],
  ['M', 'Distance measure'],
  ['P', 'Place probe'],
  ['A', 'Angle measure'],
  ['Space', 'Play / pause'],
  ['F', 'Frame experiment'],
  ['G', 'Toggle grid'],
  ['H', 'Toggle irradiance heatmap'],
  ['R', 'Reset simulation'],
  ['Del / ⌫', 'Delete selected'],
  ['⌘ / Ctrl + D', 'Duplicate selected'],
  ['⌘ / Ctrl + Z', 'Undo'],
  ['⇧ + ⌘ / Ctrl + Z', 'Redo'],
  ['⌘ / Ctrl + S', 'Save project'],
  ['⌘ / Ctrl + O', 'Open project'],
  ['⌘ / Ctrl + 0', 'Fit view'],
  ['← ↑ → ↓', 'Nudge selection'],
  ['?', 'This shortcut sheet'],
  ['Esc', 'Close / deselect'],
]

export function GuideModal() {
  const open = useStore((s) => s.guideOpen)
  const experimentId = useStore((s) => s.experimentId)
  const setGuideOpen = useStore((s) => s.setGuideOpen)
  const loadExperiment = useStore((s) => s.loadExperiment)
  const experiment = EXPERIMENTS.find((e) => e.id === experimentId)
  const [catalogOpen, setCatalogOpen] = useState(false)

  if (!open) return null

  const closeGuide = () => {
    setCatalogOpen(false)
    setGuideOpen(false)
  }

  if (!experiment || catalogOpen) {
    return (
      <div className="modal-backdrop" onClick={closeGuide}>
        <div className="modal" onClick={(e) => e.stopPropagation()}>
          <div className="modal-head">
            <div>
              <div className="eyebrow">Preset experiments</div>
              <h2>Optical bench library</h2>
              <p>{EXPERIMENTS.length} preconfigured scenes, each paired with the equations and approximations behind it.</p>
            </div>
            <button type="button" className="modal-close" onClick={closeGuide} aria-label="Close">
              <X size={14} />
            </button>
          </div>
          <div className="modal-body">
            {experiment ? (
              <div className="btn-row" style={{ marginBottom: 12 }}>
                <button type="button" className="btn" onClick={() => setCatalogOpen(false)}>
                  Back to guide
                </button>
              </div>
            ) : null}
            <div className="exp-grid">
              {EXPERIMENTS.map((item, index) => (
                <button
                  type="button"
                  className={`exp-tile${item.id === experimentId ? ' current' : ''}`}
                  key={item.id}
                  onClick={() => {
                    loadExperiment(item.id)
                    setCatalogOpen(false)
                    setGuideOpen(false)
                  }}
                >
                  <span className="tag">
                    {String(index + 1).padStart(2, '0')} · {item.category}
                  </span>
                  <h3>{item.title}</h3>
                  <p>{item.subtitle}</p>
                  <span className="open">
                    Open experiment <ArrowUpRight size={10} />
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="modal-backdrop" onClick={closeGuide}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <div className="eyebrow">
              {experiment.category} · lab note {String(EXPERIMENTS.findIndex((e) => e.id === experiment.id) + 1).padStart(2, '0')}
            </div>
            <h2>{experiment.title}</h2>
            <p>{experiment.description}</p>
          </div>
          <button type="button" className="modal-close" onClick={closeGuide} aria-label="Close">
            <X size={14} />
          </button>
        </div>
        <div className="modal-body">
          <div className="guide-grid">
            <div>
              <div className="guide-section">
                <h3>What is happening</h3>
                <ul className="physics-list">
                  {experiment.physics.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
              {experiment.approximation ? (
                <div className="guide-section">
                  <h3>Approximation note</h3>
                  <div className="approx">
                    <strong>Model boundary.</strong> {experiment.approximation}
                  </div>
                </div>
              ) : null}
            </div>
            <div>
              <div className="guide-section">
                <h3>Governing equations</h3>
                {experiment.equations.map((equation) => (
                  <div className="equation-card" key={equation.label}>
                    <div className="lbl">{equation.label}</div>
                    <div className="formula">{equation.formula}</div>
                    {equation.note ? <div className="note">{equation.note}</div> : null}
                  </div>
                ))}
              </div>
              <div className="btn-row">
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => {
                    loadExperiment(experiment.id)
                    setGuideOpen(false)
                  }}
                >
                  Reload experiment
                </button>
                <button type="button" className="btn" onClick={() => setCatalogOpen(true)}>
                  Browse experiments
                </button>
                <button type="button" className="btn" onClick={() => setGuideOpen(false)}>
                  Back to bench
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function ShortcutsModal() {
  const open = useStore((s) => s.shortcutsOpen)
  const setOpen = useStore((s) => s.setShortcutsOpen)
  if (!open) return null
  return (
    <div className="modal-backdrop" onClick={() => setOpen(false)}>
      <div className="modal" style={{ width: 'min(680px, 100%)' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <div className="eyebrow">Keyboard · pointer</div>
            <h2>Work the bench faster</h2>
            <p>Every shortcut is live. Measurements and probes also have canvas tools in the upper-left HUD.</p>
          </div>
          <button type="button" className="modal-close" onClick={() => setOpen(false)} aria-label="Close">
            <X size={14} />
          </button>
        </div>
        <div className="modal-body">
          <div className="shortcut-grid">
            {SHORTCUTS.map(([keys, label]) => (
              <div className="shortcut-row" key={keys}>
                <span>{label}</span>
                <kbd>{keys}</kbd>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts)
  const dismiss = useStore((s) => s.dismissToast)
  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((toast) => (
        <div className={`toast ${toast.tone}`} key={toast.id}>
          <span className="toast-dot" />
          <span>{toast.message}</span>
          <button type="button" className="toast-close" onClick={() => dismiss(toast.id)} aria-label="Dismiss">
            ×
          </button>
        </div>
      ))}
    </div>
  )
}
