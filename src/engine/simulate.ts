import type { RenderSettings, Scene, SimulationSummary, TraceResult } from './types'
import { buildSummary } from './illumination'
import { compileScene } from './geometry'
import { traceScene } from './raytracer'

export interface SimulationResult {
  trace: TraceResult
  summary: SimulationSummary
  totalMs: number
}

/** Compile once, then feed the same scene graph to the trace and the summary. */
export function simulateScene(scene: Scene, settings: RenderSettings): SimulationResult {
  const started = performance.now()
  const compiled = compileScene(scene)
  const trace = traceScene(
    scene,
    {
      quality: settings.quality,
      spectralSamples: settings.spectralSamples,
      maxBounces: settings.maxBounces,
    },
    compiled,
  )
  const summary = buildSummary(scene, trace, settings, compiled)
  return { trace, summary, totalMs: performance.now() - started }
}
