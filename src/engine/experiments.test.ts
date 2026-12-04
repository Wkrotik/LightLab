import { describe, expect, it } from 'vitest'
import { EXPERIMENTS, buildExperiment } from './experiments'
import { traceScene } from './raytracer'

describe('experiment presets', () => {
  it('exposes twelve documented experiments', () => {
    expect(EXPERIMENTS).toHaveLength(12)
    for (const experiment of EXPERIMENTS) {
      expect(experiment.title.length).toBeGreaterThan(0)
      expect(experiment.description.length).toBeGreaterThan(0)
      expect(experiment.physics.length).toBeGreaterThan(0)
      expect(experiment.equations.length).toBeGreaterThan(0)
    }
  })

  it.each(EXPERIMENTS.map((experiment) => [experiment.id]))(
    'builds and traces %s',
    (id) => {
      const scene = buildExperiment(id)
      expect(scene).not.toBeNull()
      if (!scene) return
      expect(scene.lights.length).toBeGreaterThan(0)
      expect(scene.objects.length).toBeGreaterThan(0)

      const result = traceScene(scene, {
        quality: 'draft',
        spectralSamples: 3,
        maxBounces: 8,
      })
      expect(result.paths.length).toBeGreaterThan(0)
      expect(result.durationMs).toBeGreaterThanOrEqual(0)
      expect(Number.isFinite(result.rayCount)).toBe(true)
      for (const path of result.paths) {
        for (const point of path.points) {
          expect(Number.isFinite(point.x)).toBe(true)
          expect(Number.isFinite(point.y)).toBe(true)
        }
      }
    },
  )
})
