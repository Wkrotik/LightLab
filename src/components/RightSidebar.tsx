import { useMemo } from 'react'
import {
  Activity,
  Copy,
  Eye,
  EyeOff,
  FlaskConical,
  Gauge,
  Layers,
  Lightbulb,
  Lock,
  Trash2,
  Unlock,
  X,
} from 'lucide-react'
import type { Light, MaterialClass, SceneObject } from '../engine/types'
import { MATERIAL_LIBRARY } from '../engine/geometry'
import {
  brewsterAngle,
  criticalAngle,
  refractiveIndexAt,
} from '../engine/optics'
import { useStore } from '../store/useStore'
import { MiniIcon } from './MiniIcon'
import {
  ColorField,
  IconAction,
  Param,
  Readout,
  Section,
  Segmented,
  SelectField,
  Tabs,
  TextField,
  Toggle,
} from './ui'
import { fmt } from '../lib/format'

const lightKindName: Record<Light['kind'], string> = {
  point: 'Point source',
  spot: 'Spotlight',
  area: 'Area emitter',
  laser: 'Laser',
  parallel: 'Collimated beam',
  directional: 'Directional light',
  sun: 'Solar source',
  rgb: 'RGB fixture',
}


const MATERIAL_CLASSES: { value: MaterialClass; label: string }[] = [
  { value: 'dielectric', label: 'Dielectric' },
  { value: 'mirror', label: 'Mirror' },
  { value: 'opaque', label: 'Opaque' },
  { value: 'filter', label: 'Filter' },
  { value: 'diffuser', label: 'Diffuser' },
  { value: 'screen', label: 'Detector' },
  { value: 'splitter', label: 'Splitter' },
  { value: 'polarizer', label: 'Polariser' },
]

const isRound = (o: SceneObject) => o.kind === 'glass-sphere' || o.kind === 'opaque-disc'
const isLens = (o: SceneObject) => o.kind === 'lens-convex' || o.kind === 'lens-concave'
const isScreen = (o: SceneObject) => o.kind === 'screen'

function MaterialPreset({ id }: { id: string }) {
  const selectedType = useStore((s) => s.selectedType)
  const selectedId = useStore((s) => s.selectedId)
  const scene = useStore((s) => s.scene)
  const updateMaterial = useStore((s) => s.updateMaterial)
  const preset = MATERIAL_LIBRARY.find((m) => m.id === id)
  const object = selectedType === 'object' ? scene.objects.find((o) => o.id === selectedId) : null
  if (!preset) return null
  return (
    <button
      type="button"
      className={`exp-card${object?.material.name === preset.name ? ' is-active' : ''}`}
      style={{ marginBottom: 4 }}
      onClick={() => {
        if (!object) return
        updateMaterial(object.id, {
          name: preset.name,
          cls: preset.cls,
          color: preset.color,
          ior: preset.ior,
          abbe: preset.abbe,
          reflectivity: preset.reflectivity,
          roughness: preset.roughness,
          absorption: preset.absorption,
          transmission: preset.transmission,
        })
      }}
      title={preset.subtitle}
    >
      <span className="material-swatch" style={{ background: preset.color, color: preset.color }} />
      <span className="exp-body" style={{ flex: 1 }}>
        <div className="exp-name">{preset.name}</div>
        <div className="exp-tag">{preset.subtitle}</div>
      </span>
      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 7.5, color: 'var(--text-4)' }}>
        n {preset.ior.toFixed(2)}
      </span>
    </button>
  )
}

function LightInspector({ light }: { light: Light }) {
  const updateLight = useStore((s) => s.updateLight)
  const duplicateSelected = useStore((s) => s.duplicateSelected)
  const removeSelected = useStore((s) => s.removeSelected)
  const setLightEnabled = useStore((s) => s.setLightEnabled)

  return (
    <>
      <div className="selection-head">
        <div className="selection-icon">
          <MiniIcon kind={light.kind} size={22} color="#d3a054" />
        </div>
        <div className="selection-title" style={{ flex: 1 }}>
          <div className="eyebrow" style={{ marginBottom: 3 }}>
            Light source · {light.kind}
          </div>
          <div className="selection-name">{light.name}</div>
          <div className="selection-meta">
            <span className={light.enabled ? 'is-live' : ''}>{light.enabled ? 'emitting' : 'off'}</span>
            <span>·</span>
            <span>{light.colorMode === 'mono' ? `${light.wavelength.toFixed(0)} nm` : 'spectral'}</span>
          </div>
        </div>
        <div className="selection-actions">
          <IconAction label="Duplicate light (Ctrl+D)" onClick={duplicateSelected}>
            <Copy size={12} />
          </IconAction>
          <IconAction label="Delete light (Del)" onClick={removeSelected} danger>
            <Trash2 size={12} />
          </IconAction>
        </div>
      </div>

      <Section title="Source">
        <TextField label="Name" value={light.name} onChange={(name) => updateLight(light.id, { name })} />
        <Toggle label="Emit light" checked={light.enabled} onChange={(v) => setLightEnabled(light.id, v)} />
        <Readout label="Source type" value={lightKindName[light.kind]} />
      </Section>

      <Section title="Transform">
        <div className="field-grid">
          <Param label="X" value={light.position.x} min={-4000} max={4000} unit="mm" onChange={(x) => updateLight(light.id, { position: { ...light.position, x } })} />
          <Param label="Y" value={light.position.y} min={-4000} max={4000} unit="mm" onChange={(y) => updateLight(light.id, { position: { ...light.position, y } })} />
        </div>
        <div className="field-grid">
          <Param label="Rotation" value={light.rotation} min={-360} max={360} unit="°" onChange={(rotation) => updateLight(light.id, { rotation })} hint="In-plane aim; 0° points along +X" />
          <Param label="Depth Z" value={light.z} min={-600} max={600} unit="mm" onChange={(z) => updateLight(light.id, { z })} hint="Used by the 3D studio" />
        </div>
        <Param label="Pitch" value={light.pitch} min={-90} max={90} unit="°" onChange={(pitch) => updateLight(light.id, { pitch })} hint="Out-of-plane tilt used by the 3D studio" />
      </Section>

      <Section title="Spectrum & power">
        <ColorField label="Colour" value={light.color} onChange={(color) => updateLight(light.id, { color })} />
        <Segmented
          label="Spectral mode"
          value={light.colorMode}
          options={[
            { value: 'spectral', label: 'Broadband' },
            { value: 'mono', label: 'Monochromatic' },
          ]}
          onChange={(colorMode) => updateLight(light.id, { colorMode })}
        />
        <Param
          label="Wavelength"
          value={light.wavelength}
          min={380}
          max={780}
          step={1}
          unit="nm"
          digits={0}
          disabled={light.colorMode !== 'mono'}
          onChange={(wavelength) => updateLight(light.id, { wavelength })}
          hint="Used by monochromatic sources and dispersive ray tracing"
        />
        <Param
          label="Power / intensity"
          value={light.intensity}
          min={0}
          max={20}
          step={0.05}
          unit="rel."
          digits={2}
          onChange={(intensity) => updateLight(light.id, { intensity })}
        />
        <Param
          label="Distance falloff"
          value={light.falloff}
          min={0}
          max={3}
          step={0.1}
          unit="exp"
          digits={2}
          onChange={(falloff) => updateLight(light.id, { falloff })}
          hint="2.0 is the physical inverse-square law"
        />
        {light.kind === 'rgb' ? (
          <div className="field-grid" style={{ gridTemplateColumns: '1fr' }}>
            <Param label="Red channel" value={light.channels[0]} min={0} max={6} step={0.05} digits={2} onChange={(v) => updateLight(light.id, { channels: [v, light.channels[1], light.channels[2]] })} />
            <Param label="Green channel" value={light.channels[1]} min={0} max={6} step={0.05} digits={2} onChange={(v) => updateLight(light.id, { channels: [light.channels[0], v, light.channels[2]] })} />
            <Param label="Blue channel" value={light.channels[2]} min={0} max={6} step={0.05} digits={2} onChange={(v) => updateLight(light.id, { channels: [light.channels[0], light.channels[1], v] })} />
          </div>
        ) : null}
        {light.kind === 'rgb' ? (
          <div className="material-readout">
            <span>Channel mix</span>
            <span style={{ display: 'flex', gap: 4 }}>
              {['#ff5d73', '#5bf0a5', '#4c9dff'].map((c, i) => (
                <span key={c} style={{ width: 12, height: 9, borderRadius: 2, background: c, opacity: 0.25 + Math.min(0.75, light.channels[i] / 3) }} />
              ))}
            </span>
          </div>
        ) : null}
      </Section>

      <Section title="Beam geometry">
        {light.kind === 'spot' ? (
          <Param label="Cone angle" value={light.beamAngle} min={2} max={170} step={1} unit="°" digits={0} onChange={(beamAngle) => updateLight(light.id, { beamAngle })} />
        ) : null}
        {light.kind === 'laser' || light.kind === 'parallel' || light.kind === 'directional' ? (
          <Param label="Beam width" value={light.beamWidth} min={0.4} max={400} step={0.2} unit="mm" onChange={(beamWidth) => updateLight(light.id, { beamWidth })} />
        ) : null}
        {light.kind === 'area' ? (
          <Param label="Emitter length" value={light.width} min={2} max={600} unit="mm" onChange={(width) => updateLight(light.id, { width })} />
        ) : null}
        <Toggle
          label="Linear polarisation"
          checked={light.polarization !== null}
          onChange={(on) => updateLight(light.id, { polarization: on ? 0 : null })}
          hint="Applies a linear polarisation state to emitted rays"
        />
        {light.polarization !== null ? (
          <Param label="Polarisation axis" value={light.polarization} min={0} max={180} unit="°" onChange={(polarization) => updateLight(light.id, { polarization })} />
        ) : null}
        <Readout label="Direction" value={`${light.rotation.toFixed(1)}°`} />
        {light.kind === 'sun' ? (
          <Readout label="Angular diameter" value="0.53° (solar disc)" />
        ) : null}
      </Section>
    </>
  )
}

function ObjectInspector({ object }: { object: SceneObject }) {
  const updateObject = useStore((s) => s.updateObject)
  const updateMaterial = useStore((s) => s.updateMaterial)
  const duplicateSelected = useStore((s) => s.duplicateSelected)
  const removeSelected = useStore((s) => s.removeSelected)
  const toggleSelectedLock = useStore((s) => s.toggleSelectedLock)
  const toggleSelectedVisible = useStore((s) => s.toggleSelectedVisible)
  const summary = useStore((s) => s.summary)

  const lensInfo = summary?.lensInfo[object.id]
  const nBlue = refractiveIndexAt(object.material.ior, object.material.abbe, 486.1)
  const nRed = refractiveIndexAt(object.material.ior, object.material.abbe, 656.3)
  const critical =
    object.material.cls === 'dielectric' && object.material.ior > 1
      ? criticalAngle(object.material.ior, 1)
      : null
  const brewster = object.material.cls === 'dielectric' ? brewsterAngle(1, object.material.ior) : null

  return (
    <>
      <div className="selection-head">
        <div className="selection-icon" style={{ borderColor: 'rgba(211,160,84,.18)', background: 'rgba(211,160,84,.055)' }}>
          <MiniIcon kind={object.kind} size={22} color="#d3a054" />
        </div>
        <div className="selection-title" style={{ flex: 1 }}>
          <div className="eyebrow" style={{ marginBottom: 3 }}>
            Optical component · {object.kind.replace(/-/g, ' ')}
          </div>
          <div className="selection-name">{object.name}</div>
          <div className="selection-meta">
            <span>{object.material.name}</span>
            <span>·</span>
            <span>n {object.material.ior.toFixed(3)}</span>
            {object.locked ? <Lock size={9} /> : null}
          </div>
        </div>
        <div className="selection-actions">
          <IconAction label="Duplicate component (Ctrl+D)" onClick={duplicateSelected}>
            <Copy size={12} />
          </IconAction>
          <IconAction label="Delete component (Del)" onClick={removeSelected} danger>
            <Trash2 size={12} />
          </IconAction>
        </div>
      </div>

      <Section title="Object">
        <TextField label="Name" value={object.name} onChange={(name) => updateObject(object.id, { name })} />
        <div className="field-grid">
          <Toggle label="Visible" checked={object.visible} onChange={(v) => updateObject(object.id, { visible: v })} />
          <Toggle label="Locked" checked={object.locked} onChange={() => toggleSelectedLock()} />
        </div>
        <div className="btn-row">
          <button type="button" className="btn wide" onClick={toggleSelectedVisible}>
            {object.visible ? <EyeOff size={12} /> : <Eye size={12} />}
            {object.visible ? 'Hide from trace' : 'Show in trace'}
          </button>
          <button type="button" className="btn" onClick={toggleSelectedLock}>
            {object.locked ? <Unlock size={12} /> : <Lock size={12} />}
          </button>
        </div>
      </Section>

      <Section title="Transform">
        <div className="field-grid">
          <Param label="X" value={object.position.x} min={-4000} max={4000} unit="mm" onChange={(x) => updateObject(object.id, { position: { ...object.position, x } })} />
          <Param label="Y" value={object.position.y} min={-4000} max={4000} unit="mm" onChange={(y) => updateObject(object.id, { position: { ...object.position, y } })} />
        </div>
        <div className="field-grid">
          <Param label="Rotation" value={object.rotation} min={-360} max={360} unit="°" onChange={(rotation) => updateObject(object.id, { rotation })} />
          <Param label="Depth Z" value={object.z} min={-600} max={600} unit="mm" onChange={(z) => updateObject(object.id, { z })} hint="Used by the 3D studio" />
        </div>
        <Param label="Pitch" value={object.pitch} min={-90} max={90} unit="°" onChange={(pitch) => updateObject(object.id, { pitch })} hint="Out-of-plane tilt used by the 3D studio" />
      </Section>

      <Section title="Geometry">
        {isRound(object) ? (
          <Param label="Radius" value={object.radius} min={5} max={1200} unit="mm" onChange={(radius) => updateObject(object.id, { radius })} />
        ) : (
          <div className="field-grid">
            <Param label={isLens(object) ? 'Clear aperture' : 'Width'} value={object.width} min={5} max={4000} unit="mm" onChange={(width) => updateObject(object.id, { width })} />
            <Param label={object.kind === 'slit' ? 'Carrier height' : 'Height'} value={object.height} min={5} max={4000} unit="mm" onChange={(height) => updateObject(object.id, { height })} />
          </div>
        )}
        {object.kind === 'mirror-curved' ? (
          <Param label="Radius of curvature" value={object.radius} min={20} max={4000} unit="mm" onChange={(radius) => updateObject(object.id, { radius })} />
        ) : null}
        {isLens(object) ? (
          <>
            <div className="field-grid">
              <Param label="Thickness" value={object.thickness} min={1} max={200} unit="mm" onChange={(thickness) => updateObject(object.id, { thickness })} />
              <Param label="Nominal focal" value={object.focalLength} min={10} max={4000} unit="mm" onChange={(focalLength) => updateObject(object.id, { focalLength })} />
            </div>
            {lensInfo ? (
              <>
                <Readout label="Thick-lens focal" value={`${lensInfo.theoreticalFocal.toFixed(1)} mm`} accent="var(--cyan-soft)" />
                <Readout label="Measured focal" value={lensInfo.measuredFocal ? `${lensInfo.measuredFocal.toFixed(1)} mm` : 'no focus in scene'} />
              </>
            ) : null}
          </>
        ) : null}
        {object.kind === 'prism' || object.kind === 'glass-block' || object.kind === 'fiber' || object.kind === 'filter' ? (
          <Param label="Thickness" value={object.thickness} min={1} max={400} unit="mm" onChange={(thickness) => updateObject(object.id, { thickness })} />
        ) : null}
        {object.kind === 'aperture' ? (
          <Param label="Opening" value={object.opening} min={2} max={object.width} unit="mm" onChange={(opening) => updateObject(object.id, { opening })} />
        ) : null}
        {object.kind === 'slit' ? (
          <>
            <div className="field-grid">
              <Param label="Slits" value={object.slitCount} min={1} max={12} step={1} digits={0} onChange={(slitCount) => updateObject(object.id, { slitCount: Math.round(slitCount) })} />
              <Param label="Spacing" value={object.slitSpacing} min={4} max={600} unit="mm" onChange={(slitSpacing) => updateObject(object.id, { slitSpacing })} />
            </div>
            <Param label="Slit width" value={object.slitWidth} min={1} max={200} unit="mm" onChange={(slitWidth) => updateObject(object.id, { slitWidth })} />
          </>
        ) : null}
        {isScreen(object) ? (
          <Readout label="Detector samples" value={`${Math.round(object.width)} mm aperture`} />
        ) : null}
      </Section>

      <Section title="Material">
        <div className="material-preset">
          <div className="field-label" style={{ marginBottom: 5 }}>
            <span>Library presets</span>
            <span className="unit">apply</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
            {MATERIAL_LIBRARY.slice(0, 8).map((m) => (
              <MaterialPreset key={m.id} id={m.id} />
            ))}
          </div>
        </div>
        <SelectField
          label="Material class"
          value={object.material.cls}
          options={MATERIAL_CLASSES}
          onChange={(cls) => updateMaterial(object.id, { cls })}
        />
        <TextField label="Material name" value={object.material.name} onChange={(name) => updateMaterial(object.id, { name })} />
        <ColorField label="Tint" value={object.material.color} onChange={(color) => updateMaterial(object.id, { color })} />
        <div className="field-grid">
          <Param label="Refractive index" value={object.material.ior} min={1} max={4} step={0.001} digits={3} onChange={(ior) => updateMaterial(object.id, { ior })} />
          <Param label="Abbe number" value={object.material.abbe} min={8} max={100} step={0.5} digits={1} onChange={(abbe) => updateMaterial(object.id, { abbe })} />
        </div>
        <div className="field-grid">
          <Param label="Reflectivity" value={object.material.reflectivity} min={0} max={1} step={0.01} digits={2} onChange={(reflectivity) => updateMaterial(object.id, { reflectivity })} />
          <Param label="Roughness" value={object.material.roughness} min={0} max={1} step={0.01} digits={2} onChange={(roughness) => updateMaterial(object.id, { roughness })} hint="Angular scatter is approximate" />
        </div>
        <div className="field-grid">
          <Param label="Transmission" value={object.material.transmission} min={0} max={1} step={0.01} digits={2} onChange={(transmission) => updateMaterial(object.id, { transmission })} />
          <Param label="Absorption" value={object.material.absorption} min={0} max={2} step={0.001} digits={3} unit="1/mm" onChange={(absorption) => updateMaterial(object.id, { absorption })} />
        </div>
        <div style={{ marginTop: 8, display: 'grid', gap: 3 }}>
          <Readout label="n at 486 nm (F line)" value={nBlue.toFixed(4)} />
          <Readout label="n at 656 nm (C line)" value={nRed.toFixed(4)} />
          <Readout label="Dispersion Δn" value={(nBlue - nRed).toFixed(4)} accent="var(--violet-soft)" />
          {critical !== null ? (
            <Readout label="Critical angle" value={`${((critical * 180) / Math.PI).toFixed(2)}°`} accent="var(--amber)" />
          ) : null}
          {brewster !== null ? (
            <Readout label="Brewster angle" value={`${((brewster * 180) / Math.PI).toFixed(2)}°`} />
          ) : null}
        </div>
      </Section>
    </>
  )
}

function ProbeInspector({ id }: { id: string }) {
  const scene = useStore((s) => s.scene)
  const summary = useStore((s) => s.summary)
  const updateProbe = useStore((s) => s.updateProbe)
  const removeSelected = useStore((s) => s.removeSelected)
  const probe = scene.probes.find((p) => p.id === id)
  const reading = summary?.probes.find((p) => p.id === id)
  if (!probe) return null
  return (
    <>
      <div className="selection-head">
        <div className="selection-icon" style={{ borderColor: 'rgba(69,240,160,.22)', background: 'rgba(69,240,160,.06)' }}>
          <Activity size={20} color="var(--mint)" />
        </div>
        <div className="selection-title" style={{ flex: 1 }}>
          <div className="eyebrow" style={{ marginBottom: 3 }}>
            Measurement probe
          </div>
          <div className="selection-name">{probe.label}</div>
          <div className="selection-meta">live irradiance sample</div>
        </div>
        <div className="selection-actions">
          <IconAction label="Delete probe" onClick={removeSelected} danger>
            <Trash2 size={12} />
          </IconAction>
        </div>
      </div>
      <Section title="Probe">
        <TextField label="Label" value={probe.label} onChange={(label) => updateProbe(probe.id, { label })} />
        <div className="field-grid">
          <Param label="X" value={probe.position.x} min={-4000} max={4000} unit="mm" onChange={(x) => updateProbe(probe.id, { position: { ...probe.position, x } })} />
          <Param label="Y" value={probe.position.y} min={-4000} max={4000} unit="mm" onChange={(y) => updateProbe(probe.id, { position: { ...probe.position, y } })} />
        </div>
        <Readout label="Irradiance E" value={reading ? reading.intensity.toFixed(3) : '—'} accent="var(--mint)" title="Relative model units; not calibrated watts" />
        <Readout label="Nearest source" value={reading?.distanceToNearestLight ? `${reading.distanceToNearestLight.toFixed(1)} mm` : 'none'} />
        {reading ? (
          <div className="material-readout">
            <span>Sampled spectrum</span>
            <span style={{ color: `rgb(${Math.round(reading.color.r * 255)}, ${Math.round(reading.color.g * 255)}, ${Math.round(reading.color.b * 255)})`, fontFamily: 'var(--font-mono)', fontSize: 8 }}>
              {reading.color.r.toFixed(2)} {reading.color.g.toFixed(2)} {reading.color.b.toFixed(2)}
            </span>
          </div>
        ) : null}
      </Section>
    </>
  )
}

function SceneOverview() {
  const scene = useStore((s) => s.scene)
  const summary = useStore((s) => s.summary)
  const experimentId = useStore((s) => s.experimentId)
  const loadExperiment = useStore((s) => s.loadExperiment)
  const setGuideOpen = useStore((s) => s.setGuideOpen)
  const leftOpen = useStore((s) => s.leftOpen)
  const toggleLeft = useStore((s) => s.toggleLeft)
  return (
    <>
      <div className="empty-selection" style={{ paddingTop: 8 }}>
        <div className="empty-orbit">
          <Layers size={20} />
        </div>
        <h3>Nothing selected</h3>
        <p>Select a light, component or probe to edit its physical parameters. Everything updates the trace immediately.</p>
        <div className="btn-row" style={{ justifyContent: 'center', marginTop: 12 }}>
          <button type="button" className="btn primary" onClick={() => { if (!leftOpen) toggleLeft() }}>
            <FlaskConical size={12} /> Open library
          </button>
        </div>
      </div>
      <Section title="Scene summary">
        <Readout label="Light sources" value={scene.lights.length} />
        <Readout label="Optical components" value={scene.objects.length} />
        <Readout label="Measurement probes" value={scene.probes.length} />
        <Readout label="Active power" value={fmt(summary?.activePower ?? 0, 2)} accent="var(--amber)" />
        <Readout label="Detected screen power" value={fmt(summary?.screenPower ?? 0, 3)} />
        <Readout label="Optical path length" value={`${fmt(summary?.opticalPathLength ?? 0, 0)} mm`} />
      </Section>
      {experimentId ? (
        <Section
          title="Active experiment"
          action={
            <button type="button" className="link-btn" onClick={() => setGuideOpen(true)}>
              guide
            </button>
          }
        >
          <Readout label="Preset" value={experimentId.replace(/-/g, ' ')} />
          <button
            type="button"
            className="btn wide"
            onClick={() => {
              const next = experimentId === 'reflection' ? 'refraction' : 'reflection'
              loadExperiment(next)
            }}
          >
            <FlaskConical size={12} /> Switch experiment
          </button>
        </Section>
      ) : null}
      <Section title="Editing">
        <div className="hint-list" style={{ marginTop: 0 }}>
          <div className="hint-row"><kbd>V</kbd> Select and transform</div>
          <div className="hint-row"><kbd>M</kbd> Distance measurement</div>
          <div className="hint-row"><kbd>P</kbd> Place irradiance probe</div>
          <div className="hint-row"><kbd>A</kbd> Angle measurement</div>
          <div className="hint-row"><kbd>⌘D</kbd> Duplicate selection</div>
          <div className="hint-row"><kbd>F</kbd> Fit the optical bench</div>
        </div>
      </Section>
    </>
  )
}

function SimulationControls() {
  const settings = useStore((s) => s.settings)
  const setSettings = useStore((s) => s.setSettings)
  const resetSettings = useStore((s) => s.resetSettings)
  const runSimulation = useStore((s) => s.runSimulation)
  const summary = useStore((s) => s.summary)
  const trace = useStore((s) => s.trace)
  return (
    <Section
      title="Simulation"
      action={
        <button type="button" className="link-btn" onClick={runSimulation} title="Recompute the ray trace now">
          recompute
        </button>
      }
    >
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
      <div className="material-readout">
        <span>Trace time</span>
        <strong style={{ color: 'var(--cyan)' }}>{fmt(trace?.durationMs ?? summary?.traceMs ?? 0, 1)} ms</strong>
      </div>
      <div className="material-readout">
        <span>Paths / budget</span>
        <strong>{trace?.rayCount ?? 0}{trace?.truncated ? ' · clipped' : ''}</strong>
      </div>
      <div className="btn-row">
        <button type="button" className="btn wide" onClick={runSimulation}>
          <Gauge size={12} /> Run trace
        </button>
        <button type="button" className="btn" onClick={resetSettings} title="Restore default simulation settings">
          Reset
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
        <Toggle label="Surface normals" checked={settings.showNormals} onChange={(showNormals) => setSettings({ showNormals })} />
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

function AnalysisPanel() {
  const scene = useStore((s) => s.scene)
  const summary = useStore((s) => s.summary)
  const experimentId = useStore((s) => s.experimentId)
  const setGuideOpen = useStore((s) => s.setGuideOpen)
  const toast = useStore((s) => s.toast)

  const events = useMemo(() => {
    if (!summary) return []
    return Object.values(summary.eventsByObject)
      .flat()
      .sort((a, b) => b.depth - a.depth)
      .slice(0, 10)
  }, [summary])

  const objectName = (id: string) => scene.objects.find((o) => o.id === id)?.name ?? 'component'
  const screenName = (id: string) => scene.objects.find((o) => o.id === id)?.name ?? 'screen'

  const copyReport = async () => {
    if (!summary) return
    const lines = [
      `LightLab report — ${scene.name}`,
      `trace ${summary.traceMs.toFixed(1)} ms · ${summary.rayCount} rays · ${summary.segmentCount} segments`,
      `active power ${summary.activePower.toFixed(2)} · screen power ${summary.screenPower.toFixed(3)}`,
      ...summary.probes.map((p) => `${p.id}: E=${p.intensity.toFixed(3)} at ${p.point.x.toFixed(1)},${p.point.y.toFixed(1)} mm`),
      ...Object.values(summary.screenProfiles).map((p) => `${screenName(p.screenId)}: peak ${p.peak.toFixed(3)}, FWHM ${p.fwhm?.toFixed(3) ?? 'n/a'}`),
    ]
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      toast('Measurement report copied', 'success')
    } catch {
      toast('Clipboard unavailable', 'warn')
    }
  }

  return (
    <>
      <Section
        title="Live measurements"
        action={
          <button type="button" className="link-btn" onClick={() => { void copyReport() }}>
            copy
          </button>
        }
      >
        {summary?.probes.length ? (
          summary.probes.map((p) => (
            <div key={p.id} className="material-readout">
              <span>{p.id}</span>
              <strong style={{ color: 'var(--mint)' }}>E {p.intensity.toFixed(3)}</strong>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 7.5, color: 'var(--text-4)' }}>
                {p.point.x.toFixed(0)},{p.point.y.toFixed(0)}
              </span>
            </div>
          ))
        ) : (
          <p className="panel-note">Place irradiance probes on the optical plane to sample the illumination field.</p>
        )}
      </Section>

      <Section title="Detector profiles">
        {summary && Object.keys(summary.screenProfiles).length ? (
          Object.values(summary.screenProfiles).map((profile) => (
            <div key={profile.screenId} style={{ marginBottom: 9 }}>
              <div className="field-label" style={{ marginBottom: 4 }}>
                <span>{screenName(profile.screenId)}</span>
                <span className="unit">{profile.samples.length} bins</span>
              </div>
              <Readout label="Peak irradiance" value={profile.peak.toFixed(3)} accent="var(--amber)" />
              <Readout label="FWHM" value={profile.fwhm ? `${profile.fwhm.toFixed(2)} mm` : 'not resolved'} />
              <Readout label="Centroid" value={`${profile.centroid.toFixed(1)} mm`} />
            </div>
          ))
        ) : (
          <p className="panel-note">Aim a beam at a detector screen to resolve its irradiance cross-section.</p>
        )}
      </Section>

      <Section title="Lens focal length">
        {summary && Object.keys(summary.lensInfo).length ? (
          Object.values(summary.lensInfo).map((lens) => (
            <div key={lens.objectId} style={{ marginBottom: 7 }}>
              <Readout label={objectName(lens.objectId)} value={lens.measuredFocal ? `${lens.measuredFocal.toFixed(1)} mm` : 'no focus'} accent="var(--cyan)" />
              <Readout label="Theory" value={`${lens.theoreticalFocal.toFixed(1)} mm`} />
              <Readout label="Centre thickness" value={`${lens.centerThickness.toFixed(1)} mm`} />
            </div>
          ))
        ) : (
          <p className="panel-note">Lens focal lengths are measured from ray intersections and compared with the thick-lens formula.</p>
        )}
      </Section>

      <Section title="Wave optics">
        {summary && Object.keys(summary.wavePatterns).length ? (
          Object.values(summary.wavePatterns).map((wave) => (
            <div key={wave.slitId} style={{ marginBottom: 7 }}>
              <Readout label={objectName(wave.slitId)} value={`${wave.wavelength.toFixed(0)} nm`} />
              <Readout label="Fringe spacing" value={`${(wave.fringeSpacing * 1000).toFixed(2)} µm`} accent="var(--violet-soft)" />
              <Readout label="Slits / pitch" value={`${wave.slitCount} · ${wave.slitSpacing.toFixed(0)} mm`} />
              <Readout label="Screen distance" value={`${wave.distance.toFixed(0)} mm`} />
            </div>
          ))
        ) : (
          <p className="panel-note">Add a multi-slit and aim coherent light at a screen; the far-field pattern appears as an inset on the canvas.</p>
        )}
      </Section>

      <Section title="Recent interactions">
        {events.length ? (
          <div className="event-list">
            {events.map((event, i) => (
              <div key={`${event.objectId}-${i}`} className="event-row">
                <span className={`event-tag${event.tir ? ' is-tir' : ''}`}>
                  {event.tir ? 'TIR' : event.refracted ? 'REFR' : 'REFL'}
                </span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="event-name">{event.objectName}</div>
                  <div className="event-meta">
                    θᵢ {event.angleIncident.toFixed(1)}°
                    {event.angleRefracted ? ` · θₜ ${event.angleRefracted.toFixed(1)}°` : ''}
                    {event.angleReflected ? ` · θᵣ ${event.angleReflected.toFixed(1)}°` : ''}
                    {` · n₁ ${event.n1.toFixed(3)} → n₂ ${event.n2.toFixed(3)}`}
                  </div>
                </div>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 7.5, color: 'var(--text-4)' }}>
                  {event.wavelength.toFixed(0)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="panel-note">Interactions appear here as rays meet optical surfaces.</p>
        )}
      </Section>

      {experimentId ? (
        <Section
          title="Experiment theory"
          action={
            <button type="button" className="link-btn" onClick={() => setGuideOpen(true)}>
              full guide
            </button>
          }
        >
          <Readout label="Preset" value={experimentId.replace(/-/g, ' ')} />
          <button type="button" className="btn wide" onClick={() => setGuideOpen(true)}>
            <FlaskConical size={12} /> Open physics explanation
          </button>
        </Section>
      ) : null}
    </>
  )
}

export function RightSidebar() {
  const selectedType = useStore((s) => s.selectedType)
  const selectedId = useStore((s) => s.selectedId)
  const scene = useStore((s) => s.scene)
  const rightTab = useStore((s) => s.rightTab)
  const setRightTab = useStore((s) => s.setRightTab)
  const toggleRight = useStore((s) => s.toggleRight)
  const rightOpen = useStore((s) => s.rightOpen)

  const light = selectedType === 'light' ? scene.lights.find((l) => l.id === selectedId) : undefined
  const object = selectedType === 'object' ? scene.objects.find((o) => o.id === selectedId) : undefined
  const probe = selectedType === 'probe' ? scene.probes.find((p) => p.id === selectedId) : undefined

  return (
    <aside className={`right-rail${rightOpen ? ' is-open' : ''}`} aria-label="Inspector">
      <div className="rail-top">
        <div className="rail-title">Inspector</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <Lightbulb size={11} style={{ color: 'var(--text-4)' }} />
          <button type="button" className="rail-close" onClick={toggleRight} title="Close inspector" aria-label="Close inspector">
            <X size={13} />
          </button>
        </div>
      </div>
      <Tabs
        value={rightTab}
        options={[
          { value: 'inspect', label: 'Inspect' },
          { value: 'physics', label: 'Analysis' },
        ]}
        onChange={setRightTab}
      />
      <div className="inspector-scroll">
        {rightTab === 'physics' ? (
          <AnalysisPanel />
        ) : (
          <>
            {light ? <LightInspector light={light} /> : object ? <ObjectInspector object={object} /> : probe ? <ProbeInspector id={probe.id} /> : <SceneOverview />}
            <SimulationControls />
            <RenderControls />
          </>
        )}
      </div>
    </aside>
  )
}
