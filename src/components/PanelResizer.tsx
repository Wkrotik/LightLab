import { useRef } from 'react'

type PanelSide = 'left' | 'right' | 'bottom'

interface PanelResizerProps {
  side: PanelSide
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  label: string
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

export function PanelResizer({ side, value, min, max, onChange, label }: PanelResizerProps) {
  const drag = useRef<{ start: number; value: number } | null>(null)

  const finish = () => {
    drag.current = null
    document.body.classList.remove('panel-resizing-x', 'panel-resizing-y')
  }

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    drag.current = {
      start: side === 'bottom' ? event.clientY : event.clientX,
      value,
    }
    document.body.classList.add(side === 'bottom' ? 'panel-resizing-y' : 'panel-resizing-x')

    const onMove = (moveEvent: PointerEvent) => {
      const current = drag.current
      if (!current) return
      const delta =
        side === 'bottom'
          ? current.start - moveEvent.clientY
          : side === 'left'
            ? moveEvent.clientX - current.start
            : current.start - moveEvent.clientX
      onChange(clamp(current.value + delta, min, max))
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      finish()
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 24 : 8
    let next: number | null = null
    if (side === 'bottom') {
      if (event.key === 'ArrowUp') next = value + step
      if (event.key === 'ArrowDown') next = value - step
    } else {
      if (event.key === 'ArrowLeft') next = side === 'left' ? value - step : value + step
      if (event.key === 'ArrowRight') next = side === 'left' ? value + step : value - step
    }
    if (next === null) return
    event.preventDefault()
    event.stopPropagation()
    onChange(clamp(next, min, max))
  }

  return (
    <div
      className={`panel-resizer is-${side}`}
      role="separator"
      aria-label={label}
      aria-orientation={side === 'bottom' ? 'horizontal' : 'vertical'}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      title={`${label} — drag or use arrow keys`}
    />
  )
}
