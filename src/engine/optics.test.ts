import { describe, expect, it } from 'vitest'
import {
  criticalAngle,
  doubleSlitIntensity,
  fresnel,
  fringeSpacing,
  refractiveIndexAt,
  refract,
  reflectionDirection,
  thickLensFocal,
} from './optics'
import { dot, norm } from './vec'

describe('refractiveIndexAt', () => {
  it('reproduces the Abbe number at the F and C lines', () => {
    const nd = 1.62
    const abbe = 36.4
    const nF = refractiveIndexAt(nd, abbe, 486.1327)
    const nC = refractiveIndexAt(nd, abbe, 656.2725)
    expect(nF).toBeGreaterThan(nd)
    expect(nC).toBeLessThan(nd)
    expect((nF - nC) / (nd - 1)).toBeCloseTo(1 / abbe, 4)
  })

  it('falls back to a constant index for an invalid Abbe number', () => {
    expect(refractiveIndexAt(1.5, 0, 500)).toBe(1.5)
  })
})

describe('Snell refraction', () => {
  it('bends toward the normal entering a denser medium', () => {
    const direction = norm({ x: 1, y: -1 })
    const normal = { x: 0, y: 1 }
    const refracted = refract(direction, normal, 1 / 1.5)
    expect(refracted).not.toBeNull()
    if (!refracted) return
    const incidentAngle = Math.acos(Math.abs(dot(direction, normal)))
    const refractedAngle = Math.acos(Math.abs(dot(norm(refracted), normal)))
    expect(refractedAngle).toBeLessThan(incidentAngle)
  })

  it('returns null for total internal reflection', () => {
    const critical = criticalAngle(1.52, 1)
    expect(critical).not.toBeNull()
    if (critical === null) return
    const angle = critical + 0.05
    const direction = { x: Math.sin(angle), y: -Math.cos(angle) }
    expect(refract(direction, { x: 0, y: 1 }, 1.52 / 1)).toBeNull()
  })
})

describe('Fresnel and reflection', () => {
  it('returns the normal-incidence reflectance of air to glass', () => {
    const result = fresnel(1, 1.5, 1)
    expect(result.reflectance).toBeCloseTo(0.04, 4)
    expect(result.transmittance).toBeCloseTo(0.96, 4)
    expect(result.tir).toBe(false)
  })

  it('flags TIR with unit reflectance', () => {
    const result = fresnel(1.52, 1, 0.3)
    expect(result.tir).toBe(true)
    expect(result.reflectance).toBe(1)
    expect(result.transmittance).toBe(0)
  })

  it('obeys the law of reflection', () => {
    const reflected = reflectionDirection({ x: 1, y: -1 }, { x: 0, y: 1 })
    expect(reflected.x).toBeCloseTo(1)
    expect(reflected.y).toBeCloseTo(1)
  })
})

describe('lenses and diffraction', () => {
  it('computes a positive focal length for a biconvex lens', () => {
    const focal = thickLensFocal(1.52, 120, -120, 18)
    expect(focal).toBeGreaterThan(0)
    expect(Number.isFinite(focal)).toBe(true)
  })

  it('computes micrometre-scale double-slit fringes', () => {
    const spacing = fringeSpacing(532e-6, 390, 64)
    expect(spacing).toBeGreaterThan(0)
    expect(spacing).toBeLessThan(0.01)
    expect(doubleSlitIntensity(0, 0.064, 0.016, 532e-6)).toBeCloseTo(1)
  })
})
