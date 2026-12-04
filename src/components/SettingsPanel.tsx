import { useEffect, useRef } from 'react'
import { SlidersHorizontal, X } from 'lucide-react'
import { useStore } from '../store/useStore'
import { Param, Section, Segmented, SelectField, Toggle } from './ui'

function SimulationControls() {
  const settings = useStore((s) => s.settings)
  const setSettings = useStore((s) => s.setSettings)
  const resetSettings = useStore((s) => s.resetSettings)
  return (
    <Section title="Simulation">
      <Segmented
        label="Quality"
        value={settings.quality}
        options={[
          { value: 'draft', label: 'Draft' },
          { value: 'balanced', label: 'Balanced' },
          { value: 'precise', label: 'Precise' },
          { value: 'ultra', label: 'Ultra' },
        ]}
        onChange={(quality) => setSettings({ quality })}
      />
      <div className="field-grid">
        <Param label="Spectral samples" value={settings.spectralSamples} min={1} max={16} step={1} digits={0} onChange={(spectralSamples) => setSettings({ spectralSamples: Math.round(spectralSamples) })} />
        <Param label="Max bounces" value={settings.maxBounces} min={1} max={24} step={1} digits={0} onChange={(maxBounces) => setSettings({ maxBounces: Math.round(maxBounces) })} />
      </div>
      <div className="switch-grid">
        <Toggle label="Live trace while dragging" checked={settings.liveDrag} onChange={(liveDrag) => setSettings({ liveDrag })} />
      </div>
      <div className="btn-row">
        <button type="button" className="btn" onClick={resetSettings} title="Restore default simulation settings">
          Reset defaults
        </button>
      </div>
    </Section>
  )
}

function RenderControls() {
  const settings = useStore((s) => s.settings)
  const setSettings = useStore((s) => s.setSettings)
  return (
    <Section title="Rendering">
      <div className="field-grid">
        <Param label="Exposure" value={settings.exposure} min={0.2} max={3} step={0.05} digits={2} onChange={(exposure) => setSettings({ exposure })} />
        <Param label="Bloom" value={settings.bloom} min={0} max={2} step={0.05} digits={2} onChange={(bloom) => setSettings({ bloom })} />
      </div>
      <div className="switch-grid">
        <Toggle label="Grid & rulers" checked={settings.showGrid} onChange={(showGrid) => setSettings({ showGrid })} />
        <Toggle label="Light rays" checked={settings.showRays} onChange={(showRays) => setSettings({ showRays })} />
        <Toggle label="Surface lighting" checked={settings.showIllumination} onChange={(showIllumination) => setSettings({ showIllumination })} />
        <Toggle label="Irradiance heatmap" checked={settings.showHeatmap} onChange={(showHeatmap) => setSettings({ showHeatmap })} />
        <Toggle label="Wave-optics inset" checked={settings.showWaveOptics} onChange={(showWaveOptics) => setSettings({ showWaveOptics })} />
        <Toggle label="Angle annotations" checked={settings.showAngles} onChange={(showAngles) => setSettings({ showAngles })} />
        <Toggle label="Labels" checked={settings.showLabels} onChange={(showLabels) => setSettings({ showLabels })} />
        <Toggle label="Photon pulses" checked={settings.showPulses} onChange={(showPulses) => setSettings({ showPulses })} />
        <Toggle label="Snap to grid" checked={settings.snapToGrid} onChange={(snapToGrid) => setSettings({ snapToGrid })} />
      </div>
      <SelectField
        label="Grid spacing"
        value={String(settings.gridStep)}
        options={['5', '10', '20', '25', '50', '100'].map((v) => ({ value: v, label: `${v} mm` }))}
        onChange={(v) => setSettings({ gridStep: Number(v) })}
      />
      <p className="panel-note">
        Rays use exact geometric optics and Fresnel coefficients. Roughness, diffusers and finite source sizes use
        sampled approximations; screens integrate a finite set of spectral samples.
      </p>
    </Section>
  )
}

export function SettingsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    requestAnimationFrame(() => panelRef.current?.focus())
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [onClose, open])

  if (!open) return null

  return (
    <div className="settings-layer">
      <div className="settings-scrim" onPointerDown={onClose} />
      <div
        ref={panelRef}
        className="settings-popover"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        tabIndex={-1}
      >
        <div className="settings-head">
          <div className="settings-heading">
            <SlidersHorizontal size={14} />
            <div>
              <div className="eyebrow">Optical engine</div>
              <h2 id="settings-title">Simulation settings</h2>
            </div>
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close settings">
            <X size={14} />
          </button>
        </div>
        <div className="settings-body">
          <SimulationControls />
          <RenderControls />
        </div>
      </div>
    </div>
  )
}
