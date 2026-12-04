import { useEffect, useRef } from 'react'
import { drawMiniIcon } from '../render2d/draw'

export function MiniIcon({
  kind,
  size = 18,
  color = '#8f99a3',
}: {
  kind: string
  size?: number
  color?: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = size * dpr
    canvas.height = size * dpr
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size, size)
    drawMiniIcon(ctx, kind, size / 2, size / 2, size * 0.92, color)
  }, [kind, size, color])
  return <canvas ref={ref} style={{ width: size, height: size }} aria-hidden="true" />
}
