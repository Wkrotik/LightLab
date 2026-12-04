import type { RGB, Vec2 } from './types'
import { clamp, dot } from './vec'

/**
 * Cauchy refractive index with an Abbe-number dispersion model.
 * n(λ) = A + B/λ², B derived from nF − nC ≈ (n_d − 1) / V_d.
 * λ is in nanometres. Valid as an optical-glass approximation.
 */
export function refractiveIndexAt(
  nd: number,
  abbe: number,
  wavelengthNm: number,
): number {
  if (!Number.isFinite(abbe) || abbe <= 1 || nd <= 1) return Math.max(1, nd)
  const lambda = Math.max(200, wavelengthNm)
  const nFminusnC = (nd - 1) / abbe
  const invF2 = 1 / (486.1327 * 486.1327)
  const invC2 = 1 / (656.2725 * 656.2725)
  const B = nFminusnC / (invF2 - invC2)
  const A = nd - B / (589.3 * 589.3)
  return Math.max(1.0001, A + B / (lambda * lambda))
}

export interface FresnelResult {
  reflectance: number
  reflectanceS: number
  reflectanceP: number
  transmittance: number
  cosI: number
  cosT: number
  tir: boolean
}

/**
 * Unpolarised / linear-polarisation Fresnel reflectance at a dielectric boundary.
 * `polarizationDeg` is measured from the s-axis (out of the simulation plane);
 * null means unpolarised. Phase is ignored.
 */
export function fresnel(
  n1: number,
  n2: number,
  cosI: number,
  polarizationDeg: number | null = null,
): FresnelResult {
  const cI = clamp(cosI, 0, 1)
  const eta = n1 / n2
  const sinT2 = eta * eta * (1 - cI * cI)
  if (sinT2 >= 1) {
    return {
      reflectance: 1,
      reflectanceS: 1,
      reflectanceP: 1,
      transmittance: 0,
      cosI: cI,
      cosT: 0,
      tir: true,
    }
  }
  const cT = Math.sqrt(Math.max(0, 1 - sinT2))
  const rs = (n1 * cI - n2 * cT) / (n1 * cI + n2 * cT)
  const rp = (n1 * cT - n2 * cI) / (n1 * cT + n2 * cI)
  const Rs = rs * rs
  const Rp = rp * rp
  let R = (Rs + Rp) / 2
  if (polarizationDeg !== null) {
    const p = (polarizationDeg * Math.PI) / 180
    R = Rs * Math.cos(p) * Math.cos(p) + Rp * Math.sin(p) * Math.sin(p)
  }
  R = clamp(R, 0, 1)
  return {
    reflectance: R,
    reflectanceS: Rs,
    reflectanceP: Rp,
    transmittance: 1 - R,
    cosI: cI,
    cosT: cT,
    tir: false,
  }
}

/**
 * Snell refraction for a unit incident direction and a surface normal facing
 * the incident ray (dot(d, n) < 0). Returns null on total internal reflection.
 */
export function refract(d: Vec2, n: Vec2, eta: number): Vec2 | null {
  const cosI = clamp(-dot(d, n), 0, 1)
  const sinT2 = eta * eta * (1 - cosI * cosI)
  if (sinT2 >= 1) return null
  const cosT = Math.sqrt(1 - sinT2)
  return {
    x: eta * d.x + (eta * cosI - cosT) * n.x,
    y: eta * d.y + (eta * cosI - cosT) * n.y,
  }
}

export function reflectionDirection(d: Vec2, n: Vec2): Vec2 {
  const k = 2 * dot(d, n)
  return { x: d.x - k * n.x, y: d.y - k * n.y }
}

/** Angle of incidence from a direction and a surface normal, radians. */
export function incidenceAngle(d: Vec2, n: Vec2): number {
  return Math.acos(clamp(Math.abs(dot(d, n)), 0, 1))
}

export function angleDegrees(a: Vec2, b: Vec2): number {
  const denom = Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y)
  if (denom < 1e-12) return 0
  return (Math.acos(clamp(dot(a, b) / denom, -1, 1)) * 180) / Math.PI
}

/** Brewster angle in radians for an interface. */
export function brewsterAngle(n1: number, n2: number): number {
  return Math.atan2(n2, n1)
}

/** Critical angle in radians, null when the interface cannot trap light. */
export function criticalAngle(n1: number, n2: number): number | null {
  if (n1 <= n2) return null
  return Math.asin(clamp(n2 / n1, 0, 1))
}

export function beerLambert(coefficient: number, distance: number): number {
  return Math.exp(-Math.max(0, coefficient) * Math.max(0, distance))
}

/** Thin symmetric-lens focal length: 1/f = (n−1)(2/R). */
export function symmetricLensFocal(n: number, radius: number): number {
  return 1 / Math.max(1e-9, (n - 1) * (2 / Math.max(1e-6, radius)))
}

/**
 * Thick symmetric lens focal length from the lensmaker equation:
 * 1/f = (n−1)(1/R1 − 1/R2) + (n−1)² t / (n R1 R2).
 */
export function thickLensFocal(
  n: number,
  radiusFront: number,
  radiusBack: number,
  thickness: number,
): number {
  const invF =
    (n - 1) * (1 / radiusFront - 1 / radiusBack) +
    ((n - 1) * (n - 1) * thickness) / (n * radiusFront * radiusBack)
  if (Math.abs(invF) < 1e-12) return Infinity
  return 1 / invF
}

/**
 * Single-slit Fraunhofer intensity (normalised to 1 at θ=0).
 * a = slit width, λ = wavelength, both in the same units.
 */
export function singleSlitIntensity(theta: number, slitWidth: number, wavelength: number): number {
  const beta = (Math.PI * slitWidth * Math.sin(theta)) / Math.max(1e-12, wavelength)
  if (Math.abs(beta) < 1e-9) return 1
  const s = Math.sin(beta) / beta
  return s * s
}

/**
 * Double-slit Fraunhofer intensity (normalised to 1 at θ=0):
 * I = cos²(π d sinθ/λ) · sinc²(π a sinθ/λ).
 */
export function doubleSlitIntensity(
  theta: number,
  spacing: number,
  slitWidth: number,
  wavelength: number,
): number {
  const wl = Math.max(1e-12, wavelength)
  const envelope = singleSlitIntensity(theta, slitWidth, wl)
  const phase = (Math.PI * spacing * Math.sin(theta)) / wl
  return Math.cos(phase) * Math.cos(phase) * envelope
}

/** Far-field fringe spacing on a screen: Δy = λL/d. */
export function fringeSpacing(wavelength: number, distance: number, spacing: number): number {
  return (wavelength * distance) / Math.max(1e-12, spacing)
}

/** Approximate luminous RGB of a blackbody, for the sun source. */
export function blackbodyRGB(temperatureK: number): RGB {
  const t = clamp(temperatureK, 1000, 12000) / 100
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592)
  const g =
    t <= 66
      ? 99.4708025861 * Math.log(t) - 161.1195681661
      : 288.1221695283 * Math.pow(t - 60, -0.0755148492)
  const b =
    t >= 66
      ? 255
      : t <= 19
        ? 0
        : 138.5177312231 * Math.log(t - 10) - 305.0447927307
  return {
    r: clamp(r / 255, 0, 1),
    g: clamp(g / 255, 0, 1),
    b: clamp(b / 255, 0, 1),
  }
}
