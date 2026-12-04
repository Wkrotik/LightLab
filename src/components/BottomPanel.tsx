import { useMemo, useState } from 'react'
import { Activity, ChevronDown, Pause, Play, RotateCcw, Waves } from 'lucide-react'
import type { ScreenProfile, WavePattern } from '../engine/types'
import { useStore } from '../store/useStore'
import { fmt } from '../lib/format'

const CYCLE = 20

function Timeline() {
  const time = useStore((s) => s.time)
  const playing = useStore((s) => s.playing)
  const togglePlaying = useStore((s) => s.togglePlaying)
  const setTime = useStore((s) => s.setTime)
  const runSimulation = useStore((s) => s.runSimulation)
  const t = Math.max(0, time)
  const shown = t % CYCLE
  const pct = (shown / CYCLE) * 100

  return (
    <div className="timeline-wrap">
      <div className="bottom-label">
        <span>Timeline</span>
        <span>{playing ? 'running' : 'paused'}</span>
      </div>
      <div className="timeline-controls">
        <button type="button" className="timeline-play" onClick={togglePlaying} title={playing ? 'Pause simulation (Space)' : 'Play simulation (Space)'}>
          {playing ? <Pause size={11} /> : <Play size={11} />}
        </button>
        <div className="timeline-time">
          {shown.toFixed(2)}
          <span> / {CYCLE.toFixed(0)} s</span>
        </div>
        <button
          type="button"
          className="hud-btn"
          style={{ width: 21, height: 21, marginLeft: 'auto' }}
          onClick={() => {
            setTime(0)
            runSimulation()
          }}
          title="Reset timeline"
        >
          <RotateCcw size={10} />
        </button>
      </div>
      <div className="timeline-track">
        <div className="timeline-fill" style={{ width: `${pct}%` }} />
        <div className="timeline-head" style={{ left: `${pct}%` }} />
        <input
          id="timeline-scrub"
          name="timeline"
          className="timeline-scrub"
          type="range"
          min={0}
          max={CYCLE}
          step={0.01}
          value={shown}
          onChange={(e) => setTime(Number(e.target.value))}
          aria-label="Simulation timeline"
          title="Scrub simulation time"
        />
      </div>
      <div className="timeline-ticks">
        <span>0</span>
        <span>5</span>
        <span>10</span>
        <span>15</span>
        <span>{CYCLE}s</span>
      </div>
    </div>
  )
}

function LiveMetrics() {
  const scene = useStore((s) => s.scene)
  const summary = useStore((s) => s.summary)
  const trace = useStore((s) => s.trace)
  const cursor = useStore((s) => s.cursor)
  const selectedType = useStore((s) => s.selectedType)
  const selectedId = useStore((s) => s.selectedId)
  const settings = useStore((s) => s.settings)

  const selected =
    selectedType === 'light'
      ? scene.lights.find((l) => l.id === selectedId)
      : selectedType === 'object'
        ? scene.objects.find((o) => o.id === selectedId)
        : selectedType === 'probe'
          ? scene.probes.find((p) => p.id === selectedId)
          : null
  const probeReading =
    selectedType === 'probe' && summary ? summary.probes.find((p) => p.id === selectedId) : undefined

  return (
    <>
      <div className="bottom-label">
        <span>Live measurements</span>
        <span>{selectedType ? selectedType : 'scene'}</span>
      </div>
      <div className="metric-grid">
        <div className="metric">
          <span className="k">Cursor X</span>
          <span className="v">{cursor ? cursor.x.toFixed(1) : '—'}</span>
        </div>
        <div className="metric">
          <span className="k">Cursor Y</span>
          <span className="v">{cursor ? cursor.y.toFixed(1) : '—'}</span>
        </div>
        <div className="metric">
          <span className="k">Active power</span>
          <span className="v accent">{fmt(summary?.activePower ?? 0, 2)}</span>
        </div>
        <div className="metric">
          <span className="k">Screen power</span>
          <span className="v mint">{fmt(summary?.screenPower ?? 0, 3)}</span>
        </div>
        {selected && 'rotation' in selected ? (
          <>
            <div className="metric">
              <span className="k">Position</span>
              <span className="v">
                {selected.position.x.toFixed(1)}, {selected.position.y.toFixed(1)}
              </span>
            </div>
            <div className="metric">
              <span className="k">{selectedType === 'light' ? 'Aim' : 'Rotation'}</span>
              <span className="v">{selected.rotation.toFixed(1)}°</span>
            </div>
          </>
        ) : (
          <>
            <div className="metric">
              <span className="k">Rays traced</span>
              <span className="v">{trace?.rayCount ?? 0}</span>
            </div>
            <div className="metric">
              <span className="k">Path length</span>
              <span className="v">{fmt(summary?.opticalPathLength ?? 0, 0)} mm</span>
            </div>
          </>
        )}
        {selectedType === 'light' && selected && 'wavelength' in selected ? (
          <>
            <div className="metric">
              <span className="k">Wavelength</span>
              <span className="v accent">{selected.wavelength.toFixed(0)} nm</span>
            </div>
            <div className="metric">
              <span className="k">Intensity</span>
              <span className="v">{selected.intensity.toFixed(2)}</span>
            </div>
          </>
        ) : null}
        {selectedType === 'object' && selected && 'material' in selected ? (
          <>
            <div className="metric">
              <span className="k">Refr. index</span>
              <span className="v accent">{selected.material.ior.toFixed(3)}</span>
            </div>
            <div className="metric">
              <span className="k">Bounces</span>
              <span className="v">{settings.maxBounces}</span>
            </div>
          </>
        ) : null}
        {selectedType === 'probe' && probeReading ? (
          <>
            <div className="metric">
              <span className="k">Probe E</span>
              <span className="v mint">{probeReading.intensity.toFixed(3)}</span>
            </div>
            <div className="metric">
              <span className="k">Nearest</span>
              <span className="v">{probeReading.distanceToNearestLight ? `${probeReading.distanceToNearestLight.toFixed(0)} mm` : '—'}</span>
            </div>
          </>
        ) : null}
      </div>
      {summary?.probes.length ? (
        <div className="probe-strip">
          {summary.probes.map((p) => (
            <span className="probe-pill" key={p.id}>
              {p.id}
              <strong>{p.intensity.toFixed(2)}</strong>
            </span>
          ))}
        </div>
      ) : null}
    </>
  )
}

function ProfileChart({ profile }: { profile: ScreenProfile }) {
  const peak = Math.max(0.000001, profile.peak)
  const points = profile.samples.map((s, i) => {
    const x = (i / Math.max(1, profile.samples.length - 1)) * 300
    const y = 58 - Math.min(1, s.intensity / peak) * 48
    return `${x.toFixed(2)},${y.toFixed(2)}`
  })
  const line = `M ${points.join(' L ')}`
  const area = `${line} L 300,62 L 0,62 Z`
  return (
    <>
      <div className="profile-chart">
        <svg viewBox="0 0 300 64" preserveAspectRatio="none" aria-label="Irradiance cross-section">
          <defs>
            <linearGradient id="profile-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#d3a054" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#d3a054" stopOpacity="0.01" />
            </linearGradient>
            <linearGradient id="profile-line" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#8a939c" />
              <stop offset="50%" stopColor="#d3a054" />
              <stop offset="100%" stopColor="#c9a46d" />
            </linearGradient>
          </defs>
          <path d={area} fill="url(#profile-fill)" />
          <path d={line} fill="none" stroke="url(#profile-line)" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
          {profile.fwhm ? (
            <line
              x1={(0.5 - profile.fwhm / 600) * 300}
              x2={(0.5 + profile.fwhm / 600) * 300}
              y1={32}
              y2={32}
              stroke="#efc783"
              strokeOpacity="0.5"
              strokeDasharray="2 2"
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
        </svg>
        <span className="profile-note">cross-section · relative E</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--text-4)', marginTop: 3 }}>
        <span>−½ aperture</span>
        <span>peak {profile.peak.toFixed(3)}</span>
        <span>+½ aperture</span>
      </div>
    </>
  )
}

function WaveChart({ wave }: { wave: WavePattern }) {
  const max = Math.max(0.000001, ...wave.samples.map((s) => s.intensity))
  const lo = wave.samples[0]?.offset ?? -1
  const hi = wave.samples[wave.samples.length - 1]?.offset ?? 1
  const points = wave.samples.map((s) => {
    const x = ((s.offset - lo) / Math.max(0.000001, hi - lo)) * 300
    const y = 58 - Math.min(1, s.intensity / max) * 48
    return `${x.toFixed(2)},${y.toFixed(2)}`
  })
  const line = `M ${points.join(' L ')}`
  return (
    <>
      <div className="profile-chart">
        <svg viewBox="0 0 300 64" preserveAspectRatio="none" aria-label="Far-field interference pattern">
          <defs>
            <linearGradient id="wave-line" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#8a939c" />
              <stop offset="100%" stopColor="#b8bfc6" />
            </linearGradient>
          </defs>
          <path d={`${line} L 300,62 L 0,62 Z`} fill="rgba(166,174,182,.1)" />
          <path d={line} fill="none" stroke="url(#wave-line)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="profile-note">far-field · scalar approximation</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--text-4)', marginTop: 3 }}>
        <span>λ {wave.wavelength.toFixed(0)} nm</span>
        <span>fringe {(wave.fringeSpacing * 1000).toFixed(2)} µm</span>
        <span>{wave.slitCount} slits</span>
      </div>
    </>
  )
}

function Analyzer({ view, onView }: { view: 'detector' | 'wave' | 'events'; onView: (v: 'detector' | 'wave' | 'events') => void }) {
  const scene = useStore((s) => s.scene)
  const summary = useStore((s) => s.summary)
  const profiles = summary ? Object.values(summary.screenProfiles) : []
  const waves = summary ? Object.values(summary.wavePatterns) : []
  const [activeProfile, setActiveProfile] = useState(0)
  const profile = profiles[Math.min(activeProfile, Math.max(0, profiles.length - 1))]
  const wave = waves[0]
  const screenName = (id: string) => scene.objects.find((o) => o.id === id)?.name ?? 'screen'
  const events = useMemo(() => {
    if (!summary) return []
    return Object.values(summary.eventsByObject)
      .flat()
      .sort((a, b) => b.depth - a.depth)
      .slice(0, 16)
  }, [summary])

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="bottom-label" style={{ marginBottom: 5 }}>
        <span>{view === 'detector' ? 'Irradiance cross-section' : view === 'wave' ? 'Interference pattern' : 'Ray interactions'}</span>
        <span style={{ display: 'flex', gap: 3 }}>
          <button type="button" className={`bottom-tab${view === 'detector' ? ' is-active' : ''}`} onClick={() => onView('detector')} title="Detector profile">
            detector
          </button>
          <button type="button" className={`bottom-tab${view === 'wave' ? ' is-active' : ''}`} onClick={() => onView('wave')} title="Far-field wave pattern">
            wave
          </button>
          <button type="button" className={`bottom-tab${view === 'events' ? ' is-active' : ''}`} onClick={() => onView('events')} title="Recent interactions">
            events
          </button>
        </span>
      </div>
      {view === 'events' ? (
        <div className="mini-event-list">
          {events.length ? (
            events.slice(0, 5).map((event, i) => (
              <div className="mini-event" key={`${event.objectId}-${i}`}>
                <span className={`event-tag${event.tir ? ' is-tir' : ''}`}>{event.tir ? 'TIR' : event.refracted ? 'R' : 'M'}</span>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{event.objectName}</span>
                <span style={{ marginLeft: 'auto', fontFamily: 'var(--font-mono)', color: 'var(--text-3)' }}>
                  θ {event.angleIncident.toFixed(0)}° · λ {event.wavelength.toFixed(0)}
                </span>
              </div>
            ))
          ) : (
            <div className="empty-mini">No ray interactions yet.</div>
          )}
        </div>
      ) : view === 'wave' ? (
        wave ? (
          <WaveChart wave={wave} />
        ) : (
          <div className="empty-mini">
            <Waves size={16} />
            <span>Add coherent light through a multi-slit to resolve a wave pattern.</span>
          </div>
        )
      ) : profile ? (
        <>
          {profiles.length > 1 ? (
            <div className="seg-row" style={{ marginBottom: 4 }}>
              {profiles.slice(0, 3).map((p, i) => (
                <button key={p.screenId} type="button" className={i === activeProfile ? 'is-active' : ''} onClick={() => setActiveProfile(i)}>
                  {screenName(p.screenId)}
                </button>
              ))}
            </div>
          ) : null}
          <ProfileChart profile={profile} />
        </>
      ) : (
        <div className="empty-mini">
          <Activity size={16} />
          <span>Add a detector screen to the beam path to measure its irradiance profile.</span>
        </div>
      )}
    </div>
  )
}

function Performance() {
  const summary = useStore((s) => s.summary)
  const trace = useStore((s) => s.trace)
  const fps = useStore((s) => s.fps)
  const settings = useStore((s) => s.settings)
  const scene = useStore((s) => s.scene)
  const rayPct = Math.min(100, ((trace?.rayCount ?? 0) / 11000) * 100)
  const segPct = Math.min(100, ((trace?.segmentCount ?? 0) / 85000) * 100)
  const fpsPct = Math.min(100, (fps / 60) * 100)
  return (
    <>
      <div className="bottom-label">
        <span>Performance</span>
        <span>{settings.quality}</span>
      </div>
      <div className="perf-bars">
        <div className="perf-row">
          <span>FPS</span>
          <span className="perf-track"><span className="perf-fill" style={{ width: `${fpsPct}%`, background: 'linear-gradient(90deg,#8a939c,#d3a054)' }} /></span>
          <span className="perf-val">{fps}</span>
        </div>
        <div className="perf-row">
          <span>trace</span>
          <span className="perf-track"><span className="perf-fill" style={{ width: `${Math.min(100, ((trace?.durationMs ?? 0) / 16) * 100)}%`, background: 'linear-gradient(90deg,#ffd166,#ff8d6b)' }} /></span>
          <span className="perf-val">{fmt(trace?.durationMs ?? 0, 1)}ms</span>
        </div>
        <div className="perf-row">
          <span>rays</span>
          <span className="perf-track"><span className="perf-fill" style={{ width: `${rayPct}%` }} /></span>
          <span className="perf-val">{trace?.rayCount ?? 0}</span>
        </div>
        <div className="perf-row">
          <span>segs</span>
          <span className="perf-track"><span className="perf-fill" style={{ width: `${segPct}%`, background: 'linear-gradient(90deg,#6e767e,#9aa3ac)' }} /></span>
          <span className="perf-val">{((trace?.segmentCount ?? 0) / 1000).toFixed(1)}k</span>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 6, fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--text-4)' }}>
        <span>{scene.objects.length} obj</span>
        <span>{scene.lights.filter((l) => l.enabled).length} src</span>
        <span>{summary?.totalPaths ?? 0} paths</span>
        {trace?.truncated ? <span style={{ color: 'var(--amber)' }}>budget</span> : null}
      </div>
    </>
  )
}

export function BottomPanel() {
  const [view, setView] = useState<'detector' | 'wave' | 'events'>('detector')
  const toggleBottom = useStore((s) => s.toggleBottom)
  const scene = useStore((s) => s.scene)
  const settings = useStore((s) => s.settings)

  return (
    <section className="bottom-panel" aria-label="Telemetry">
      <div className="bottom-head">
        <div className="bottom-tab is-active" style={{ pointerEvents: 'none' }}>Telemetry</div>
        <span style={{ marginLeft: 8, fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--text-4)' }}>
          {scene.name} · {settings.quality} · {settings.maxBounces} bounces
        </span>
        <button
          type="button"
          className="rail-close"
          style={{ marginLeft: 'auto' }}
          onClick={toggleBottom}
          title="Collapse telemetry panel"
          aria-label="Collapse telemetry panel"
        >
          <ChevronDown size={13} />
        </button>
      </div>
      <div className="bottom-grid">
        <div className="bottom-cell">
          <Timeline />
        </div>
        <div className="bottom-cell">
          <LiveMetrics />
        </div>
        <div className="bottom-cell">
          <Analyzer view={view} onView={setView} />
        </div>
        <div className="bottom-cell bottom-performance">
          <Performance />
        </div>
      </div>
    </section>
  )
}
