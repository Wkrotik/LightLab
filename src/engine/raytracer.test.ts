import { describe, expect, it } from 'vitest'
import { createLight, createObject, createScene } from './geometry'
import { traceScene } from './raytracer'
import type { Scene } from './types'
import { V } from './vec'

const options = { quality: 'draft' as const, spectralSamples: 3, maxBounces: 8 }

const basicScene = (withMirror = false): Scene => {
  const scene = createScene('ray test')
  const laser = createLight('laser', V(-120, 0))
  laser.rotation = 0
  laser.beamWidth = 2
  scene.lights.push(laser)
  if (withMirror) {
    const mirror = createObject('mirror-flat', V(0, 0))
    mirror.rotation = 0
    scene.objects.push(mirror)
  }
  return scene
}

describe('traceScene', () => {
  it('reaches a detector screen and records the hit', () => {
    const scene = basicScene()
    const screen = createObject('screen', V(120, 0))
    screen.rotation = 90
    screen.width = 120
    scene.objects.push(screen)

    const result = traceScene(scene, options)
    expect(result.paths.length).toBeGreaterThan(0)
    expect(result.screenHits.length).toBeGreaterThan(0)
    const hit = result.screenHits[0]
    expect(hit.screenId).toBe(screen.id)
    expect(hit.intensity).toBeGreaterThan(0)
    expect(result.truncated).toBe(false)
  })

  it('reflects from a plane mirror according to the law of reflection', () => {
    const scene = basicScene(true)
    scene.lights[0].position = V(0, 120)
    scene.lights[0].rotation = -90
    const screen = createObject('screen', V(0, 220))
    screen.rotation = 0
    screen.width = 180
    scene.objects.push(screen)

    const result = traceScene(scene, options)
    const reflection = result.events.find((event) => event.objectId === scene.objects[0].id)
    expect(reflection).toBeDefined()
    expect(reflection?.angleIncident).toBeCloseTo(0, 5)
    expect(reflection?.reflected?.y).toBeGreaterThan(0)
    expect(result.screenHits.some((hit) => hit.screenId === screen.id)).toBe(true)
  })

  it('refracts through a glass block without losing every ray', () => {
    const scene = basicScene()
    const block = createObject('glass-block', V(0, 0))
    block.width = 80
    block.height = 160
    scene.objects.push(block)
    const screen = createObject('screen', V(140, 0))
    screen.rotation = 90
    scene.objects.push(screen)

    const result = traceScene(scene, options)
    const dielectric = result.events.find((event) => event.objectId === block.id)
    expect(dielectric).toBeDefined()
    expect(dielectric?.n2).toBeGreaterThan(1)
    expect(dielectric?.refracted).toBeDefined()
    expect(result.screenHits.length).toBeGreaterThan(0)
  })

  it('produces wavelength-dependent paths inside a prism', () => {
    const scene = createScene('dispersion test')
    const light = createLight('parallel', V(-200, 0))
    light.beamWidth = 120
    light.colorMode = 'spectral'
    scene.lights.push(light)
    const prism = createObject('prism', V(0, 0))
    scene.objects.push(prism)

    const result = traceScene(scene, { quality: 'balanced', spectralSamples: 7, maxBounces: 8 })
    expect(result.paths.length).toBeGreaterThan(3)
    const wavelengths = new Set(result.paths.map((path) => Math.round(path.wavelength)))
    expect(wavelengths.size).toBeGreaterThan(1)
    const exitEvents = result.events.filter((event) => event.objectId === prism.id)
    expect(exitEvents.length).toBeGreaterThan(1)
    expect(exitEvents.some((event) => event.angleRefracted !== undefined)).toBe(true)
  })
})
