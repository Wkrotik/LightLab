import type { Light, RGB } from './types'
import { clamp } from './vec'

export const wavelengthToRGB = (nm: number): RGB => {
  const wl = clamp(nm, 380, 780)
  let r = 0
  let g = 0
  let b = 0
  if (wl < 440) {
    r = -(wl - 440) / 60
    b = 1
  } else if (wl < 490) {
    g = (wl - 440) / 50
    b = 1
  } else if (wl < 510) {
    g = 1
    b = -(wl - 510) / 20
  } else if (wl < 580) {
    r = (wl - 510) / 70
    g = 1
  } else if (wl < 645) {
    r = 1
    g = -(wl - 645) / 65
  } else {
    r = 1
  }
  const edge =
    wl < 420 ? 0.3 + (0.7 * (wl - 380)) / 40 : wl > 700 ? 0.3 + (0.7 * (780 - wl)) / 80 : 1
  const gamma = 0.85
  return {
    r: Math.pow(clamp(r * edge, 0, 1), gamma),
    g: Math.pow(clamp(g * edge, 0, 1), gamma),
    b: Math.pow(clamp(b * edge, 0, 1), gamma),
  }
}

export const hexToRgb = (hex: string): RGB => {
  let h = hex.trim().replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return { r: 1, g: 1, b: 1 }
  return {
    r: parseInt(h.slice(0, 2), 16) / 255,
    g: parseInt(h.slice(2, 4), 16) / 255,
    b: parseInt(h.slice(4, 6), 16) / 255,
  }
}

export const rgbToHex = (c: RGB): string => {
  const to = (v: number) =>
    Math.round(clamp(v, 0, 1) * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${to(c.r)}${to(c.g)}${to(c.b)}`
}

export const rgbToCss = (c: RGB, alpha = 1): string => {
  const r = Math.round(clamp(c.r, 0, 1) * 255)
  const g = Math.round(clamp(c.g, 0, 1) * 255)
  const b = Math.round(clamp(c.b, 0, 1) * 255)
  return alpha >= 1 ? `rgb(${r} ${g} ${b})` : `rgb(${r} ${g} ${b} / ${alpha})`
}

export const mixRGB = (a: RGB, b: RGB, t: number): RGB => ({
  r: a.r + (b.r - a.r) * t,
  g: a.g + (b.g - a.g) * t,
  b: a.b + (b.b - a.b) * t,
})

export const scaleRGB = (a: RGB, s: number): RGB => ({ r: a.r * s, g: a.g * s, b: a.b * s })

export const addRGB = (a: RGB, b: RGB): RGB => ({ r: a.r + b.r, g: a.g + b.g, b: a.b + b.b })

export const luminance = (c: RGB): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b

export interface SpectralSample {
  wavelength: number
  weight: number
  color: RGB
}

const SAMPLE_RANGE: [number, number] = [410, 680]

const sampleWavelengths = (count: number): number[] => {
  if (count <= 1) return [550]
  const out: number[] = []
  const [lo, hi] = SAMPLE_RANGE
  for (let i = 0; i < count; i++) out.push(lo + ((hi - lo) * i) / (count - 1))
  return out
}

/**
 * Reconstruct a non-negative emission spectrum whose additive RGB matches the
 * requested source colour. This is a small NNLS solve (projected gradient).
 * It is a metameric approximation, not a measured SPD.
 */
const reconstructWeights = (target: RGB, wavelengths: number[]): number[] => {
  const cols = wavelengths.map((w) => {
    const c = wavelengthToRGB(w)
    const m = Math.max(c.r, c.g, c.b, 1e-4)
    return { r: c.r / m, g: c.g / m, b: c.b / m }
  })
  const t = {
    r: target.r / Math.max(target.r, target.g, target.b, 1e-4),
    g: target.g / Math.max(target.r, target.g, target.b, 1e-4),
    b: target.b / Math.max(target.r, target.g, target.b, 1e-4),
  }
  const n = wavelengths.length
  let w = new Array(n).fill(1 / Math.max(1, n))
  // Estimate Lipschitz constant of the normal equations.
  let lip = 0
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const d =
        cols[i].r * cols[j].r + cols[i].g * cols[j].g + cols[i].b * cols[j].b
      lip += Math.abs(d)
    }
  }
  const step = 1 / Math.max(lip, 1e-3)
  for (let iter = 0; iter < 220; iter++) {
    const grad = new Array(n).fill(0)
    for (let i = 0; i < n; i++) {
      let fitR = 0
      let fitG = 0
      let fitB = 0
      for (let j = 0; j < n; j++) {
        fitR += cols[j].r * w[j]
        fitG += cols[j].g * w[j]
        fitB += cols[j].b * w[j]
      }
      grad[i] =
        cols[i].r * (fitR - t.r) +
        cols[i].g * (fitG - t.g) +
        cols[i].b * (fitB - t.b) +
        // small smoothness prior keeps the spectrum continuous
        0.002 * (w[i] - (w[Math.max(0, i - 1)] + w[Math.min(n - 1, i + 1)]) / 2)
    }
    w = w.map((v, i) => Math.max(0, v - step * grad[i]))
    const mx = Math.max(...w, 1e-6)
    if (mx > 4) w = w.map((v) => (v * 4) / mx)
  }
  const mx = Math.max(...w, 1e-6)
  return w.map((v) => v / mx)
}

export const spectralSamplesForLight = (light: Light, count: number): SpectralSample[] => {
  if (light.kind === 'rgb') {
    const ch = light.channels.map((v) => Math.max(0, v))
    const mx = Math.max(...ch, 1e-6)
    const wls = [630, 532, 460]
    return wls.map((wavelength, i) => ({
      wavelength,
      weight: ch[i] / mx,
      color: wavelengthToRGB(wavelength),
    }))
  }
  if (light.colorMode === 'mono') {
    return [
      {
        wavelength: light.wavelength,
        weight: 1,
        color: wavelengthToRGB(light.wavelength),
      },
    ]
  }
  const base = hexToRgb(light.color)
  const target: RGB = {
    r: 0.12 + 0.88 * base.r,
    g: 0.12 + 0.88 * base.g,
    b: 0.12 + 0.88 * base.b,
  }
  const wls = sampleWavelengths(Math.max(1, count))
  const weights = reconstructWeights(target, wls)
  return wls.map((wavelength, i) => ({
    wavelength,
    weight: Math.max(0.0015, weights[i]),
    color: wavelengthToRGB(wavelength),
  }))
}

export const sourceRGB = (light: Light): RGB => {
  if (light.kind === 'rgb') {
    const n = Math.max(light.channels[0], light.channels[1], light.channels[2], 1e-6)
    return {
      r: light.channels[0] / n,
      g: light.channels[1] / n,
      b: light.channels[2] / n,
    }
  }
  return hexToRgb(light.color)
}

export const sourceDescription = (light: Light): string => {
  if (light.kind === 'rgb') return 'RGB fixture'
  if (light.colorMode === 'mono') return `${light.wavelength} nm`
  return light.color.toUpperCase()
}
