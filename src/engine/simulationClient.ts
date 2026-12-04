import type { RenderSettings, Scene } from './types'
import { simulateScene, type SimulationResult } from './simulate'

interface PendingSimulation {
  id: number
  scene: Scene
  settings: RenderSettings
  onResult: (result: SimulationResult) => void
}

let worker: Worker | null = null
let workerUnavailable = false
let inFlight: PendingSimulation | null = null
let queued: PendingSimulation | null = null
let sequence = 0

const runOnMainThread = (pending: PendingSimulation) => {
  pending.onResult(simulateScene(pending.scene, pending.settings))
}

const pump = () => {
  if (!queued || inFlight) return

  if (workerUnavailable || typeof Worker === 'undefined') {
    const pending = queued
    queued = null
    runOnMainThread(pending)
    return
  }

  if (!worker) {
    try {
      worker = new Worker(new URL('./simulation.worker.ts', import.meta.url), { type: 'module' })
    } catch {
      workerUnavailable = true
      pump()
      return
    }

    worker.onmessage = (event: MessageEvent<{ id: number; result: SimulationResult }>) => {
      const pending = inFlight
      inFlight = null
      if (pending && event.data.id === pending.id) pending.onResult(event.data.result)
      pump()
    }

    worker.onerror = () => {
      worker?.terminate()
      worker = null
      workerUnavailable = true
      const pending = queued ?? inFlight
      inFlight = null
      queued = null
      if (pending) runOnMainThread(pending)
    }
  }

  const pending = queued
  queued = null
  inFlight = pending
  worker.postMessage({ id: pending.id, scene: pending.scene, settings: pending.settings })
}

/**
 * Queue a trace. Intermediate requests are coalesced, and only one simulation
 * runs at a time, keeping the main thread free for drawing and pointer input.
 */
export const requestSimulation = (
  scene: Scene,
  settings: RenderSettings,
  onResult: (result: SimulationResult) => void,
): number => {
  const id = ++sequence
  queued = { id, scene, settings, onResult }
  pump()
  return id
}

import.meta.hot?.dispose(() => {
  worker?.terminate()
  worker = null
})
