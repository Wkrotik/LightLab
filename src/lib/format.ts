export const fmt = (v: number, digits = 1): string => {
  if (!Number.isFinite(v)) return '0'
  if (v === 0) return '0'
  if (Math.abs(v) >= 100000 || Math.abs(v) < 0.001) return v.toExponential(2)
  return Number(v.toFixed(digits)).toString()
}
