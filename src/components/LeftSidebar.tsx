import { useMemo, useState } from 'react'
import {
  ChevronRight,
  Eye,
  EyeOff,
  FlaskConical,
  GripVertical,
  Layers,
  Lightbulb,
  Lock,
  Search,
  Shapes,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import type { LightKind, ObjectKind } from '../engine/types'
import { MATERIAL_LIBRARY } from '../engine/geometry'
import { EXPERIMENTS } from '../engine/experiments'
import { useStore } from '../store/useStore'
import { MiniIcon } from './MiniIcon'

const LIGHTS: { kind: LightKind; label: string; meta: string; icon: string }[] = [
  { kind: 'point', label: 'Point light', meta: 'inverse-square', icon: 'point' },
  { kind: 'spot', label: 'Spotlight', meta: 'cone · falloff', icon: 'spot' },
  { kind: 'area', label: 'Area light', meta: 'soft shadows', icon: 'area' },
  { kind: 'laser', label: 'Laser', meta: 'coherent beam', icon: 'laser' },
  { kind: 'parallel', label: 'Parallel beam', meta: 'collimated', icon: 'parallel' },
  { kind: 'directional', label: 'Directional', meta: 'parallel rays', icon: 'directional' },
  { kind: 'sun', label: 'Sunlight', meta: 'solar disc', icon: 'sun' },
  { kind: 'rgb', label: 'RGB fixture', meta: '3 channels', icon: 'rgb' },
]

const OBJECTS: { kind: ObjectKind; label: string; meta: string }[] = [
  { kind: 'mirror-flat', label: 'Plane mirror', meta: 'specular' },
  { kind: 'mirror-curved', label: 'Curved mirror', meta: 'concave arc' },
  { kind: 'lens-convex', label: 'Convex lens', meta: 'converging' },
  { kind: 'lens-concave', label: 'Concave lens', meta: 'diverging' },
  { kind: 'prism', label: 'Prism', meta: 'dispersion' },
  { kind: 'glass-block', label: 'Glass block', meta: 'dielectric' },
  { kind: 'glass-sphere', label: 'Glass sphere', meta: 'spherical' },
  { kind: 'opaque', label: 'Opaque body', meta: 'blocker' },
  { kind: 'opaque-disc', label: 'Opaque disc', meta: 'shadow caster' },
  { kind: 'filter', label: 'Colour filter', meta: 'absorption' },
  { kind: 'diffuser', label: 'Diffuser', meta: 'scatter' },
  { kind: 'fiber', label: 'Fibre optic', meta: 'light pipe' },
  { kind: 'aperture', label: 'Aperture', meta: 'opening' },
  { kind: 'slit', label: 'Double slit', meta: 'interference' },
  { kind: 'beam-splitter', label: 'Beam splitter', meta: '50 / 50' },
  { kind: 'polarizer', label: 'Polariser', meta: 'Malus' },
  { kind: 'screen', label: 'Detector screen', meta: 'irradiance' },
]


const lightKindName: Record<LightKind, string> = {
  point: 'Point',
  spot: 'Spot',
  area: 'Area',
  laser: 'Laser',
  parallel: 'Parallel',
  directional: 'Directional',
  sun: 'Sun',
  rgb: 'RGB',
}

const objectKindName: Record<ObjectKind, string> = {
  'mirror-flat': 'Mirror',
  'mirror-curved': 'Curved mirror',
  'lens-convex': 'Convex lens',
  'lens-concave': 'Concave lens',
  prism: 'Prism',
  'glass-block': 'Glass block',
  'glass-sphere': 'Glass sphere',
  opaque: 'Opaque body',
  'opaque-disc': 'Opaque disc',
  filter: 'Filter',
  diffuser: 'Diffuser',
  fiber: 'Fibre',
  aperture: 'Aperture',
  slit: 'Double slit',
  'beam-splitter': 'Beam splitter',
  polarizer: 'Polariser',
  screen: 'Screen',
}

const dragPayload = (payload: unknown) => (e: React.DragEvent) => {
  e.dataTransfer.setData('application/x-lightsim', JSON.stringify(payload))
  e.dataTransfer.effectAllowed = 'copy'
}

export function LeftSidebar() {
  const scene = useStore((s) => s.scene)
  const experimentId = useStore((s) => s.experimentId)
  const selectedType = useStore((s) => s.selectedType)
  const selectedId = useStore((s) => s.selectedId)
  const addLight = useStore((s) => s.addLight)
  const addObject = useStore((s) => s.addObject)
  const addProbe = useStore((s) => s.addProbe)
  const loadExperiment = useStore((s) => s.loadExperiment)
  const select = useStore((s) => s.select)
  const clearSelection = useStore((s) => s.clearSelection)
  const updateObject = useStore((s) => s.updateObject)
  const updateLight = useStore((s) => s.updateLight)
  const removeSelected = useStore((s) => s.removeSelected)
  const toast = useStore((s) => s.toast)
  const toggleLeft = useStore((s) => s.toggleLeft)
  const leftOpen = useStore((s) => s.leftOpen)

  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'library' | 'scene'>('library')
  const q = query.trim().toLowerCase()

  const lights = useMemo(() => LIGHTS.filter((l) => !q || `${l.label} ${l.meta} ${l.kind}`.toLowerCase().includes(q)), [q])
  const objects = useMemo(
    () => OBJECTS.filter((o) => !q || `${o.label} ${o.meta} ${o.kind}`.toLowerCase().includes(q)),
    [q],
  )
  const materials = useMemo(
    () => MATERIAL_LIBRARY.filter((m) => !q || `${m.name} ${m.subtitle} ${m.cls}`.toLowerCase().includes(q)),
    [q],
  )
  const experiments = useMemo(
    () => EXPERIMENTS.filter((e) => !q || `${e.title} ${e.category} ${e.subtitle}`.toLowerCase().includes(q)),
    [q],
  )

  const applyMaterial = (presetId: string) => {
    const preset = MATERIAL_LIBRARY.find((m) => m.id === presetId)
    if (!preset) return
    const selectedObject =
      selectedType === 'object' ? scene.objects.find((o) => o.id === selectedId) : undefined
    const material = {
      name: preset.name,
      cls: preset.cls,
      color: preset.color,
      ior: preset.ior,
      abbe: preset.abbe,
      reflectivity: preset.reflectivity,
      roughness: preset.roughness,
      absorption: preset.absorption,
      transmission: preset.transmission,
    }
    if (selectedObject) {
      updateObject(selectedObject.id, { material })
      toast(`${preset.name} applied to ${selectedObject.name}`, 'success')
    } else {
      addObject('glass-block')
      const created = useStore.getState()
      if (created.selectedId) updateObject(created.selectedId, { material, name: `${preset.name} block` })
      toast(`${preset.name} block added — select it to adjust`, 'info')
    }
  }

  const sceneRows = [
    ...scene.lights.map((l) => ({
      id: l.id,
      type: 'light' as const,
      name: l.name,
      meta: lightKindName[l.kind],
      icon: l.kind,
      enabled: l.enabled,
    })),
    ...scene.objects.map((o) => ({
      id: o.id,
      type: 'object' as const,
      name: o.name,
      meta: objectKindName[o.kind],
      icon: o.kind,
      enabled: o.visible,
      locked: o.locked,
    })),
    ...scene.probes.map((p) => ({
      id: p.id,
      type: 'probe' as const,
      name: p.label,
      meta: 'irradiance probe',
      icon: 'probe',
      enabled: true,
    })),
  ]

  return (
    <aside className={`left-rail${leftOpen ? ' is-open' : ''}`} aria-label="Library">
      <div className="rail-top">
        <div className="rail-title">Workspace</div>
        <button
          type="button"
          className="rail-close"
          onClick={toggleLeft}
          title="Close library"
          aria-label="Close library"
        >
          <X size={13} />
        </button>
      </div>

      <div style={{ padding: '10px 12px 0' }}>
        <div className="lib-search">
          <Search size={12} />
          <input
            id="library-search"
            name="librarySearch"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search optics, materials, experiments…"
            aria-label="Search library"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              style={{
                position: 'absolute',
                right: 7,
                top: '50%',
                transform: 'translateY(-50%)',
                border: 0,
                background: 'transparent',
                color: 'var(--text-4)',
                padding: 2,
              }}
              aria-label="Clear search"
            >
              <X size={11} />
            </button>
          ) : null}
        </div>
        <div className="seg-row" role="tablist" aria-label="Library view">
          <button type="button" className={tab === 'library' ? 'is-active' : ''} onClick={() => setTab('library')}>
            Library
          </button>
          <button type="button" className={tab === 'scene' ? 'is-active' : ''} onClick={() => setTab('scene')}>
            Scene · {sceneRows.length}
          </button>
        </div>
      </div>

      <div className="rail-scroll">
        {tab === 'scene' ? (
          <>
            <div className="section-head">
              <span>Scene graph</span>
              <span className="count">{sceneRows.length} entities</span>
            </div>
            <div className="exp-list">
              {sceneRows.length === 0 ? (
                <div className="rail-foot" style={{ marginTop: 0 }}>
                  The scene is empty. Add a light and a detector from the <strong>Library</strong> tab.
                </div>
              ) : (
                sceneRows.map((row) => {
                  const active = selectedType === row.type && selectedId === row.id
                  return (
                    <div
                      key={`${row.type}:${row.id}`}
                      className={`exp-card${active ? ' is-active' : ''}`}
                      style={{ cursor: 'pointer', paddingRight: 4 }}
                      onClick={() => select(row.type, row.id)}
                    >
                      <span style={{ width: 20, display: 'grid', placeItems: 'center', color: active ? 'var(--cyan)' : 'var(--text-3)' }}>
                        {row.type === 'probe' ? (
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5 }}>⊕</span>
                        ) : (
                          <MiniIcon kind={row.icon} size={16} color={active ? '#d3a054' : '#89939d'} />
                        )}
                      </span>
                      <span className="exp-body" style={{ flex: 1, minWidth: 0 }}>
                        <div className="exp-name" style={{ color: row.enabled ? undefined : 'var(--text-4)', textDecoration: row.enabled ? undefined : 'line-through' }}>
                          {row.name}
                        </div>
                        <div className="exp-tag">{row.meta}</div>
                      </span>
                      {row.type === 'object' && 'locked' in row && row.locked ? (
                        <Lock size={10} style={{ color: 'var(--text-4)' }} />
                      ) : null}
                      {row.type !== 'probe' ? (
                        <button
                          type="button"
                          title={row.enabled ? 'Disable / hide' : 'Enable / show'}
                          onClick={(e) => {
                            e.stopPropagation()
                            if (row.type === 'light') updateLight(row.id, { enabled: !row.enabled })
                            else updateObject(row.id, { visible: !row.enabled })
                          }}
                          style={{ border: 0, background: 'transparent', color: row.enabled ? 'var(--text-3)' : 'var(--text-4)', padding: 4 }}
                        >
                          {row.enabled ? <Eye size={12} /> : <EyeOff size={12} />}
                        </button>
                      ) : null}
                    </div>
                  )
                })
              )}
            </div>
            <div className="btn-row" style={{ marginTop: 10 }}>
              <button type="button" className="btn wide" onClick={() => addProbe({ x: 0, y: 0 })}>
                <span style={{ fontFamily: 'var(--font-mono)' }}>⊕</span> Add probe at origin
              </button>
              <button
                type="button"
                className="btn danger"
                onClick={removeSelected}
                disabled={!selectedType}
                title="Delete selection (Del)"
              >
                <Trash2 size={12} />
              </button>
            </div>
            {selectedType ? (
              <button type="button" className="btn wide" style={{ marginTop: 6 }} onClick={clearSelection}>
                Clear selection
              </button>
            ) : null}
          </>
        ) : (
          <>
            {lights.length ? (
              <>
                <div className="section-head">
                  <span>Light sources</span>
                  <span className="count">{lights.length}</span>
                </div>
                <div className="lib-grid">
                  {lights.map((l) => (
                    <button
                      key={l.kind}
                      type="button"
                      className="lib-card"
                      draggable
                      onDragStart={dragPayload({ kind: 'light', lightKind: l.kind })}
                      onClick={() => addLight(l.kind)}
                      title={`Add ${l.label.toLowerCase()} — or drag onto the canvas`}
                    >
                      <span className="lib-icon">
                        <MiniIcon kind={l.icon} size={18} />
                      </span>
                      <span className="lib-label">{l.label}</span>
                      <span className="lib-meta">{l.meta}</span>
                      <GripVertical size={10} className="drag-mark" />
                    </button>
                  ))}
                </div>
              </>
            ) : null}

            {objects.length ? (
              <>
                <div className="section-head">
                  <span>Optical components</span>
                  <span className="count">{objects.length}</span>
                </div>
                <div className="lib-grid">
                  {objects.map((o) => (
                    <button
                      key={o.kind}
                      type="button"
                      className="lib-card is-violet"
                      draggable
                      onDragStart={dragPayload({ kind: 'object', objectKind: o.kind })}
                      onClick={() => addObject(o.kind)}
                      title={`Add ${o.label.toLowerCase()} — or drag onto the canvas`}
                    >
                      <span className="lib-icon">
                        <MiniIcon kind={o.kind} size={18} color="#89939d" />
                      </span>
                      <span className="lib-label">{o.label}</span>
                      <span className="lib-meta">{o.meta}</span>
                      <GripVertical size={10} className="drag-mark" />
                    </button>
                  ))}
                </div>
              </>
            ) : null}

            {materials.length ? (
              <>
                <div className="section-head">
                  <span>Material library</span>
                  <span className="count">apply / add</span>
                </div>
                <div className="exp-list">
                  {materials.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className="exp-card"
                      onClick={() => applyMaterial(m.id)}
                      title={
                        selectedType === 'object'
                          ? `Apply ${m.name} to the selected object`
                          : `Add a ${m.name} glass block`
                      }
                    >
                      <span
                        className="material-swatch"
                        style={{ background: m.color, color: m.color, width: 9, height: 9 }}
                      />
                      <span className="exp-body" style={{ flex: 1 }}>
                        <div className="exp-name">{m.name}</div>
                        <div className="exp-tag">{m.subtitle}</div>
                      </span>
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: 10,
                          color: 'var(--text-4)',
                          textTransform: 'uppercase',
                          letterSpacing: '0.06em',
                        }}
                      >
                        {m.cls}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="rail-foot" style={{ marginTop: 8 }}>
                  {selectedType === 'object'
                    ? 'Click a material to replace the selected object’s optical properties.'
                    : 'Click a material to add a glass block, or select an object first to apply it.'}
                </div>
              </>
            ) : null}

            {experiments.length ? (
              <>
                <div className="section-head">
                  <span>Preset experiments</span>
                  <span className="count">{experiments.length}</span>
                </div>
                <div className="exp-list">
                  {experiments.map((exp, index) => (
                    <button
                      key={exp.id}
                      type="button"
                      className={`exp-card${experimentId === exp.id ? ' is-active' : ''}`}
                      onClick={() => loadExperiment(exp.id)}
                      title={exp.description}
                    >
                      <span className="exp-num">{String(EXPERIMENTS.findIndex((e) => e.id === exp.id) + 1 || index + 1).padStart(2, '0')}</span>
                      <span className="exp-body" style={{ flex: 1 }}>
                        <div className="exp-name">{exp.title}</div>
                        <div className="exp-tag">{exp.category}</div>
                      </span>
                      <ChevronRight size={11} style={{ color: 'var(--text-4)' }} />
                    </button>
                  ))}
                </div>
              </>
            ) : null}

            {!lights.length && !objects.length && !materials.length && !experiments.length ? (
              <div className="rail-foot">No matches for “{query}”. Try “lens”, “mirror”, “flint” or “interference”.</div>
            ) : null}
          </>
        )}

        <div className="rail-foot">
          <strong>Quick start</strong>
          <br />
          Drag components onto the optical plane. Select any object to inspect and edit its physical properties.
          <br />
          <span style={{ color: 'var(--text-4)' }}>Middle-drag to pan · scroll to zoom · F to fit</span>
        </div>
        <div className="rail-foot" style={{ borderColor: 'transparent', paddingLeft: 2, fontStyle: 'normal' }}>
          <Layers size={10} /> engine v1 · geometric optics
          <br />
          <Sparkles size={9} /> <FlaskConical size={9} /> <Lightbulb size={9} /> <Shapes size={9} />
        </div>
      </div>
    </aside>
  )
}
