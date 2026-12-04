import { create } from 'zustand'
import type {
  Camera2D,
  Light,
  LightKind,
  Material,
  ObjectKind,
  Probe,
  RenderSettings,
  SavedProject,
  Scene,
  SceneObject,
  SimulationSummary,
  ToolMode,
  TraceResult,
  Vec2,
} from '../engine/types'
import { compileScene, createLight, createObject, createScene, uid } from '../engine/geometry'
import { buildExperiment, EXPERIMENTS } from '../engine/experiments'
import { requestSimulation } from '../engine/simulationClient'

export const DEFAULT_SETTINGS: RenderSettings = {
  quality: 'balanced',
  spectralSamples: 7,
  maxBounces: 10,
  exposure: 1.15,
  bloom: 0.6,
  showGrid: true,
  showRays: true,
  showIllumination: true,
  showHeatmap: false,
  showWaveOptics: true,
  showAngles: false,
  showLabels: true,
  showPulses: true,
  snapToGrid: false,
  gridStep: 20,
  liveDrag: true,
}

const STORAGE_KEY = 'lightsim.project.v2'
let simulationRequest = 0
const HISTORY_LIMIT = 80

type SelectionType = 'light' | 'object' | 'probe'

interface Snapshot {
  scene: Scene
  settings: RenderSettings
  experimentId: string | null
}

export interface ToastMessage {
  id: string
  message: string
  tone: 'info' | 'success' | 'warn'
}

interface HistoryState {
  past: Snapshot[]
  future: Snapshot[]
}

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T

const snapshotOf = (scene: Scene, settings: RenderSettings, experimentId: string | null): Snapshot => ({
  scene: clone(scene),
  settings: clone(settings),
  experimentId,
})

let lastHistoryKey = ''
let lastHistoryAt = 0

const record = (state: StoreState, key: string): HistoryState => {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
  if (lastHistoryKey === key && now - lastHistoryAt < 700) {
    lastHistoryAt = now
    return { past: state.past, future: [] }
  }
  lastHistoryKey = key
  lastHistoryAt = now
  return {
    past: [...state.past, snapshotOf(state.scene, state.settings, state.experimentId)].slice(-HISTORY_LIMIT),
    future: [],
  }
}

/* The first build opened with a demo experiment. Upgrade once to a blank
   bench; after that, the user's own autosaved session is restored normally. */
const STARTUP_BLANK_KEY = 'lightsim.startup.blank.v1'
if (typeof localStorage !== 'undefined') {
  try {
    if (!localStorage.getItem(STARTUP_BLANK_KEY)) {
      localStorage.removeItem(STORAGE_KEY)
      localStorage.setItem(STARTUP_BLANK_KEY, '1')
    }
  } catch {
    /* storage can be unavailable in private mode */
  }
}

const readSavedProject = (): SavedProject | null => {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as SavedProject
    if (!parsed || parsed.version !== 1 || !parsed.scene) return null
    if (!Array.isArray(parsed.scene.lights) || !Array.isArray(parsed.scene.objects)) return null
    if (!Array.isArray(parsed.scene.probes)) parsed.scene.probes = []
    return parsed
  } catch {
    return null
  }
}

const initialProject = (() => {
  const saved = readSavedProject()
  if (saved) {
    return {
      scene: saved.scene,
      settings: { ...DEFAULT_SETTINGS, ...saved.settings },
      experimentId: saved.experimentId,
      camera: saved.camera ?? { x: 0, y: 0, zoom: 1 },
    }
  }
  return {
    scene: createScene('Untitled laboratory'),
    settings: { ...DEFAULT_SETTINGS },
    experimentId: null,
    camera: { x: 0, y: 0, zoom: 1 },
  }
})()

const initialWidth = typeof window === 'undefined' ? 1440 : window.innerWidth

type SavedView = {
  leftOpen: boolean
  rightOpen: boolean
  bottomOpen: boolean
  leftWidth: number
  rightWidth: number
  bottomHeight: number
}

const VIEW_STORAGE_KEY = 'lightsim.view.v1'
const clampPanel = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback

const readSavedView = (): SavedView | null => {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(VIEW_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SavedView>
    return {
      leftOpen: initialWidth > 1120 && (typeof parsed.leftOpen === 'boolean' ? parsed.leftOpen : true),
      rightOpen: initialWidth > 860 && (typeof parsed.rightOpen === 'boolean' ? parsed.rightOpen : true),
      bottomOpen: typeof parsed.bottomOpen === 'boolean' ? parsed.bottomOpen : true,
      leftWidth: clampPanel(parsed.leftWidth, 260, 200, 380),
      rightWidth: clampPanel(parsed.rightWidth, 312, 260, 460),
      bottomHeight: clampPanel(parsed.bottomHeight, 180, 160, 360),
    }
  } catch {
    return null
  }
}

const savedView = readSavedView()

const findSelectionStillValid = (scene: Scene, type: SelectionType | null, id: string | null): boolean => {
  if (!type || !id) return false
  if (type === 'light') return scene.lights.some((l) => l.id === id)
  if (type === 'object') return scene.objects.some((o) => o.id === id)
  return scene.probes.some((p) => p.id === id)
}

export interface StoreState {
  scene: Scene
  settings: RenderSettings
  camera: Camera2D
  viewport: { width: number; height: number }
  tool: ToolMode
  selectedType: SelectionType | null
  selectedId: string | null
  experimentId: string | null
  playing: boolean
  time: number
  trace: TraceResult | null
  summary: SimulationSummary | null
  lastTraceMs: number
  traceRevision: number
  fps: number
  past: Snapshot[]
  future: Snapshot[]
  toasts: ToastMessage[]
  guideOpen: boolean
  shortcutsOpen: boolean
  leftOpen: boolean
  rightOpen: boolean
  bottomOpen: boolean
  leftWidth: number
  rightWidth: number
  bottomHeight: number
  dragging: boolean
  historyKey?: string

  select: (type: SelectionType, id: string) => void
  clearSelection: () => void
  addLight: (kind: LightKind, position?: Vec2) => void
  addObject: (kind: ObjectKind, position?: Vec2) => void
  addProbe: (position: Vec2) => void
  updateLight: (id: string, patch: Partial<Light>) => void
  updateObject: (id: string, patch: Partial<SceneObject>) => void
  updateMaterial: (id: string, patch: Partial<Material>) => void
  updateProbe: (id: string, patch: Partial<Probe>) => void
  removeSelected: () => void
  duplicateSelected: () => void
  toggleSelectedLock: () => void
  toggleSelectedVisible: () => void
  setLightEnabled: (id: string, enabled: boolean) => void
  moveBy: (dx: number, dy: number) => void
  setCamera: (camera: Partial<Camera2D>) => void
  panBy: (dx: number, dy: number) => void
  zoomAt: (factor: number, screenAnchor?: Vec2) => void
  fitView: () => void
  setViewport: (width: number, height: number) => void
  setTool: (tool: ToolMode) => void
  setSettings: (patch: Partial<RenderSettings>) => void
  resetSettings: () => void
  setPlaying: (playing: boolean) => void
  togglePlaying: () => void
  setTime: (time: number) => void
  setFps: (fps: number) => void
  setProjectName: (name: string) => void
  loadExperiment: (id: string) => void
  newScene: () => void
  runSimulation: () => void
  undo: () => void
  redo: () => void
  saveProject: () => void
  exportProject: () => SavedProject
  importProject: (json: string) => boolean
  toast: (message: string, tone?: ToastMessage['tone']) => void
  dismissToast: (id: string) => void
  setGuideOpen: (open: boolean) => void
  setShortcutsOpen: (open: boolean) => void
  toggleLeft: () => void
  toggleRight: () => void
  toggleBottom: () => void
  setLeftWidth: (width: number) => void
  setRightWidth: (width: number) => void
  setBottomHeight: (height: number) => void
  setDragging: (dragging: boolean) => void
}

export const useStore = create<StoreState>((set, get) => ({
  scene: initialProject.scene,
  settings: initialProject.settings,
  camera: initialProject.camera,
  viewport: { width: 1200, height: 760 },
  tool: 'select',
  selectedType: null,
  selectedId: null,
  experimentId: initialProject.experimentId,
  playing: false,
  time: 0,
  trace: null,
  summary: null,
  lastTraceMs: 0,
  traceRevision: 0,
  fps: 0,
  past: [],
  future: [],
  toasts: [],
  guideOpen: false,
  shortcutsOpen: false,
  leftOpen: savedView?.leftOpen ?? initialWidth > 1120,
  rightOpen: savedView?.rightOpen ?? initialWidth > 860,
  bottomOpen: savedView?.bottomOpen ?? true,
  leftWidth: savedView?.leftWidth ?? 260,
  rightWidth: savedView?.rightWidth ?? 312,
  bottomHeight: savedView?.bottomHeight ?? 180,
  dragging: false,

  select: (type, id) => set({ selectedType: type, selectedId: id }),
  clearSelection: () => set({ selectedType: null, selectedId: null }),

  addLight: (kind, position) => {
    const state = get()
    const history = record(state, `add:light:${kind}:${uid('h')}`)
    const index = state.scene.lights.length + state.scene.objects.length
    const angle = index * 2.399963
    const radius = 36 + Math.min(160, 24 * Math.sqrt(index))
    const at = position ?? {
      x: state.camera.x + Math.cos(angle) * radius,
      y: state.camera.y + Math.sin(angle) * radius,
    }
    const light = createLight(kind, at)
    set({
      ...history,
      scene: { ...state.scene, lights: [...state.scene.lights, light] },
      selectedType: 'light',
      selectedId: light.id,
      experimentId: state.experimentId,
    })
    get().toast(`${light.name} added`, 'success')
  },

  addObject: (kind, position) => {
    const state = get()
    const history = record(state, `add:object:${kind}:${uid('h')}`)
    const index = state.scene.lights.length + state.scene.objects.length
    const angle = index * 2.399963
    const radius = 36 + Math.min(160, 24 * Math.sqrt(index))
    const at = position ?? {
      x: state.camera.x + Math.cos(angle) * radius,
      y: state.camera.y + Math.sin(angle) * radius,
    }
    const object = createObject(kind, at)
    set({
      ...history,
      scene: { ...state.scene, objects: [...state.scene.objects, object] },
      selectedType: 'object',
      selectedId: object.id,
    })
    get().toast(`${object.name} added`, 'success')
  },

  addProbe: (position) => {
    const state = get()
    const history = record(state, `add:probe:${uid('h')}`)
    const index = state.scene.probes.length + 1
    const probe: Probe = { id: uid('probe'), position, label: `P${index}` }
    set({
      ...history,
      scene: { ...state.scene, probes: [...state.scene.probes, probe] },
      selectedType: 'probe',
      selectedId: probe.id,
    })
  },

  updateLight: (id, patch) => {
    const state = get()
    const key = `light:${id}:${Object.keys(patch).sort().join(',')}`
    const history = record(state, key)
    set({
      ...history,
      scene: {
        ...state.scene,
        lights: state.scene.lights.map((l) => (l.id === id ? { ...l, ...patch } : l)),
      },
    })
  },

  updateObject: (id, patch) => {
    const state = get()
    const key = `object:${id}:${Object.keys(patch).sort().join(',')}`
    const history = record(state, key)
    set({
      ...history,
      scene: {
        ...state.scene,
        objects: state.scene.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)),
      },
    })
  },

  updateMaterial: (id, patch) => {
    const state = get()
    const key = `material:${id}:${Object.keys(patch).sort().join(',')}`
    const history = record(state, key)
    set({
      ...history,
      scene: {
        ...state.scene,
        objects: state.scene.objects.map((o) =>
          o.id === id ? { ...o, material: { ...o.material, ...patch } } : o,
        ),
      },
    })
  },

  updateProbe: (id, patch) => {
    const state = get()
    const history = record(state, `probe:${id}`)
    set({
      ...history,
      scene: {
        ...state.scene,
        probes: state.scene.probes.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      },
    })
  },

  removeSelected: () => {
    const state = get()
    const { selectedType: type, selectedId: id } = state
    if (!type || !id) return
    if (type === 'object') {
      const object = state.scene.objects.find((o) => o.id === id)
      if (object?.locked) {
        get().toast('Object is locked — unlock it first', 'warn')
        return
      }
    }
    const history = record(state, `remove:${type}:${id}`)
    const scene = { ...state.scene }
    if (type === 'light') scene.lights = scene.lights.filter((l) => l.id !== id)
    if (type === 'object') scene.objects = scene.objects.filter((o) => o.id !== id)
    if (type === 'probe') scene.probes = scene.probes.filter((p) => p.id !== id)
    set({ ...history, scene, selectedType: null, selectedId: null })
    get().toast('Removed from scene')
  },

  duplicateSelected: () => {
    const state = get()
    const { selectedType: type, selectedId: id } = state
    if (!type || !id) return
    const history = record(state, `duplicate:${type}:${id}`)
    const offset = { x: 28, y: -28 }
    if (type === 'light') {
      const source = state.scene.lights.find((l) => l.id === id)
      if (!source) return
      const copy: Light = {
        ...clone(source),
        id: uid('light'),
        name: `${source.name} copy`,
        position: { x: source.position.x + offset.x, y: source.position.y + offset.y },
      }
      set({ ...history, scene: { ...state.scene, lights: [...state.scene.lights, copy] }, selectedId: copy.id })
    } else if (type === 'object') {
      const source = state.scene.objects.find((o) => o.id === id)
      if (!source) return
      const copy: SceneObject = {
        ...clone(source),
        id: uid('obj'),
        name: `${source.name} copy`,
        position: { x: source.position.x + offset.x, y: source.position.y + offset.y },
        locked: false,
      }
      set({ ...history, scene: { ...state.scene, objects: [...state.scene.objects, copy] }, selectedId: copy.id })
    } else {
      const source = state.scene.probes.find((p) => p.id === id)
      if (!source) return
      const copy: Probe = {
        ...clone(source),
        id: uid('probe'),
        label: `${source.label}′`,
        position: { x: source.position.x + offset.x, y: source.position.y + offset.y },
      }
      set({ ...history, scene: { ...state.scene, probes: [...state.scene.probes, copy] }, selectedId: copy.id })
    }
    get().toast('Duplicated', 'success')
  },

  toggleSelectedLock: () => {
    const state = get()
    if (state.selectedType !== 'object' || !state.selectedId) return
    const object = state.scene.objects.find((o) => o.id === state.selectedId)
    if (!object) return
    get().updateObject(object.id, { locked: !object.locked })
  },

  toggleSelectedVisible: () => {
    const state = get()
    if (state.selectedType !== 'object' || !state.selectedId) return
    const object = state.scene.objects.find((o) => o.id === state.selectedId)
    if (!object) return
    get().updateObject(object.id, { visible: !object.visible })
  },

  setLightEnabled: (id, enabled) => get().updateLight(id, { enabled }),

  moveBy: (dx, dy) => {
    const state = get()
    if (state.selectedType === 'light' && state.selectedId) {
      const light = state.scene.lights.find((l) => l.id === state.selectedId)
      if (light) get().updateLight(light.id, { position: { x: light.position.x + dx, y: light.position.y + dy } })
    } else if (state.selectedType === 'object' && state.selectedId) {
      const object = state.scene.objects.find((o) => o.id === state.selectedId)
      if (object && !object.locked) {
        get().updateObject(object.id, { position: { x: object.position.x + dx, y: object.position.y + dy } })
      }
    } else if (state.selectedType === 'probe' && state.selectedId) {
      const probe = state.scene.probes.find((p) => p.id === state.selectedId)
      if (probe) get().updateProbe(probe.id, { position: { x: probe.position.x + dx, y: probe.position.y + dy } })
    }
  },

  setCamera: (camera) => set({ camera: { ...get().camera, ...camera } }),

  panBy: (dx, dy) => set({ camera: { ...get().camera, x: get().camera.x + dx, y: get().camera.y + dy } }),

  zoomAt: (factor, anchor) => {
    const state = get()
    const { camera, viewport } = state
    const nextZoom = Math.max(0.22, Math.min(4.5, camera.zoom * factor))
    if (!anchor) {
      set({ camera: { ...camera, zoom: nextZoom } })
      return
    }
    const wx = camera.x + (anchor.x - viewport.width / 2) / camera.zoom
    const wy = camera.y - (anchor.y - viewport.height / 2) / camera.zoom
    const x = wx - (anchor.x - viewport.width / 2) / nextZoom
    const y = wy + (anchor.y - viewport.height / 2) / nextZoom
    set({ camera: { x, y, zoom: nextZoom } })
  },

  fitView: () => {
    const state = get()
    if (!state.scene.lights.length && !state.scene.objects.length && !state.scene.probes.length) {
      set({ camera: { x: 0, y: 0, zoom: 1 } })
      return
    }
    const compiled = compileScene(state.scene)
    const b = compiled.bounds
    const spanX = Math.max(160, b.maxX - b.minX)
    const spanY = Math.max(120, b.maxY - b.minY)
    const zoom = Math.max(0.22, Math.min(3.2, Math.min((state.viewport.width - 150) / spanX, (state.viewport.height - 140) / spanY)))
    set({
      camera: {
        x: (b.minX + b.maxX) / 2,
        y: (b.minY + b.maxY) / 2,
        zoom,
      },
    })
  },

  setViewport: (width, height) => set({ viewport: { width, height } }),

  setTool: (tool) => set({ tool }),

  setSettings: (patch) => {
    const state = get()
    const history = record(state, `settings:${Object.keys(patch).sort().join(',')}`)
    set({ ...history, settings: { ...state.settings, ...patch } })
  },

  resetSettings: () => {
    const state = get()
    const history = record(state, 'settings:reset')
    const experiment = state.experimentId ? EXPERIMENTS.find((e) => e.id === state.experimentId) : undefined
    set({ ...history, settings: { ...DEFAULT_SETTINGS, ...(experiment?.settings ?? {}) } })
    get().toast('Render settings reset')
  },

  setPlaying: (playing) => set({ playing }),
  togglePlaying: () => set({ playing: !get().playing }),
  setTime: (time) => set({ time }),
  setFps: (fps) => set({ fps }),

  setProjectName: (name) => {
    const state = get()
    const history = record(state, 'scene:name')
    set({ ...history, scene: { ...state.scene, name } })
  },

  loadExperiment: (id) => {
    const state = get()
    const definition = EXPERIMENTS.find((e) => e.id === id)
    if (!definition) return
    const built = buildExperiment(id)
    if (!built) return
    const history = record(state, `experiment:${id}`)
    set({
      ...history,
      scene: built,
      settings: { ...DEFAULT_SETTINGS, ...(definition.settings ?? {}) },
      camera: definition.camera ?? { x: 0, y: 0, zoom: 1 },
      experimentId: id,
      selectedType: null,
      selectedId: null,
      time: 0,
      playing: false,
      guideOpen: false,
    })
    get().toast(`Experiment loaded — ${definition.title}`, 'success')
  },

  newScene: () => {
    const state = get()
    const history = record(state, 'scene:new')
    set({
      ...history,
      scene: createScene('Untitled laboratory'),
      settings: { ...DEFAULT_SETTINGS },
      camera: { x: 0, y: 0, zoom: 1 },
      experimentId: null,
      selectedType: null,
      selectedId: null,
      time: 0,
      playing: false,
    })
    get().toast('New scene created')
  },

  runSimulation: () => {
    const { scene, settings } = get()
    const request = ++simulationRequest

    if (!scene.lights.length && !scene.objects.length) {
      set((state) =>
        state.trace || state.summary
          ? { trace: null, summary: null, lastTraceMs: 0, traceRevision: state.traceRevision + 1 }
          : {},
      )
      return
    }

    requestSimulation(scene, settings, (result) => {
      const current = get()
      if (request !== simulationRequest || current.scene !== scene) return
      set((state) => ({
        trace: result.trace,
        summary: result.summary,
        lastTraceMs: result.summary.traceMs,
        traceRevision: state.traceRevision + 1,
      }))
    })
  },

  undo: () => {
    const state = get()
    const previous = state.past[state.past.length - 1]
    if (!previous) {
      get().toast('Nothing to undo', 'warn')
      return
    }
    const current = snapshotOf(state.scene, state.settings, state.experimentId)
    lastHistoryKey = ''
    set({
      scene: clone(previous.scene),
      settings: clone(previous.settings),
      experimentId: previous.experimentId,
      past: state.past.slice(0, -1),
      future: [current, ...state.future].slice(0, HISTORY_LIMIT),
      selectedType: findSelectionStillValid(previous.scene, state.selectedType, state.selectedId) ? state.selectedType : null,
      selectedId: findSelectionStillValid(previous.scene, state.selectedType, state.selectedId) ? state.selectedId : null,
    })
  },

  redo: () => {
    const state = get()
    const next = state.future[0]
    if (!next) {
      get().toast('Nothing to redo', 'warn')
      return
    }
    const current = snapshotOf(state.scene, state.settings, state.experimentId)
    lastHistoryKey = ''
    set({
      scene: clone(next.scene),
      settings: clone(next.settings),
      experimentId: next.experimentId,
      past: [...state.past, current].slice(-HISTORY_LIMIT),
      future: state.future.slice(1),
      selectedType: findSelectionStillValid(next.scene, state.selectedType, state.selectedId) ? state.selectedType : null,
      selectedId: findSelectionStillValid(next.scene, state.selectedType, state.selectedId) ? state.selectedId : null,
    })
  },

  exportProject: () => {
    const state = get()
    return {
      version: 1,
      name: state.scene.name,
      scene: clone(state.scene),
      settings: clone(state.settings),
      experimentId: state.experimentId,
      savedAt: new Date().toISOString(),
      camera: { ...state.camera },
    }
  },

  saveProject: () => {
    const project = get().exportProject()
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(project))
      const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${project.name.replace(/[^\w-]+/g, '_').toLowerCase() || 'lightsim'}.lightsim.json`
      a.click()
      URL.revokeObjectURL(url)
      get().toast('Project saved', 'success')
    } catch {
      get().toast('Could not save project', 'warn')
    }
  },

  importProject: (json) => {
    try {
      const parsed = JSON.parse(json) as SavedProject
      if (!parsed || parsed.version !== 1 || !parsed.scene) throw new Error('bad project')
      if (!Array.isArray(parsed.scene.lights) || !Array.isArray(parsed.scene.objects)) throw new Error('bad scene')
      if (!Array.isArray(parsed.scene.probes)) parsed.scene.probes = []
      set({
        scene: parsed.scene,
        settings: { ...DEFAULT_SETTINGS, ...parsed.settings },
        camera: parsed.camera ?? { x: 0, y: 0, zoom: 1 },
        experimentId: parsed.experimentId ?? null,
        past: [],
        future: [],
        selectedType: null,
        selectedId: null,
        time: 0,
        playing: false,
      })
      lastHistoryKey = ''
      get().toast('Project opened')
      return true
    } catch {
      get().toast('That file is not a valid LightLab project', 'warn')
      return false
    }
  },

  toast: (message, tone = 'info') => {
    const toast: ToastMessage = { id: uid('toast'), message, tone }
    set({ toasts: [...get().toasts, toast].slice(-4) })
    setTimeout(() => get().dismissToast(toast.id), 3600)
  },

  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  setGuideOpen: (guideOpen) => set({ guideOpen }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  toggleLeft: () => set({ leftOpen: !get().leftOpen }),
  toggleRight: () => set({ rightOpen: !get().rightOpen }),
  toggleBottom: () => set({ bottomOpen: !get().bottomOpen }),
  setLeftWidth: (leftWidth) => set({ leftWidth: Math.max(200, Math.min(380, leftWidth)) }),
  setRightWidth: (rightWidth) => set({ rightWidth: Math.max(260, Math.min(460, rightWidth)) }),
  setBottomHeight: (bottomHeight) => set({ bottomHeight: Math.max(160, Math.min(360, bottomHeight)) }),
  setDragging: (dragging) => set({ dragging }),
}))

/* Persist the working project locally, independent of explicit Save. */
let autosaveTimer: number | undefined
if (typeof window !== 'undefined') {
  useStore.subscribe((state, previous) => {
    if (
      state.scene === previous.scene &&
      state.settings === previous.settings &&
      state.camera === previous.camera &&
      state.experimentId === previous.experimentId
    ) {
      return
    }
    if (autosaveTimer) window.clearTimeout(autosaveTimer)
    autosaveTimer = window.setTimeout(() => {
      try {
        const snapshot = useStore.getState().exportProject()
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
      } catch {
        /* storage can be unavailable in private mode */
      }
    }, 500)
  })
}

/* Keep the workspace arrangement across reloads/restarts. */
if (typeof window !== 'undefined') {
  useStore.subscribe((state, previous) => {
    if (
      state.leftOpen === previous.leftOpen &&
      state.rightOpen === previous.rightOpen &&
      state.bottomOpen === previous.bottomOpen &&
      state.leftWidth === previous.leftWidth &&
      state.rightWidth === previous.rightWidth &&
      state.bottomHeight === previous.bottomHeight
    ) {
      return
    }
    const view: SavedView = {
      leftOpen: state.leftOpen,
      rightOpen: state.rightOpen,
      bottomOpen: state.bottomOpen,
      leftWidth: state.leftWidth,
      rightWidth: state.rightWidth,
      bottomHeight: state.bottomHeight,
    }
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, JSON.stringify(view))
    } catch {
      /* storage can be unavailable in private mode */
    }
  })
}
