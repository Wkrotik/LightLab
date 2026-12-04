import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { fmt } from '../lib/format'

export function Param({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  unit,
  digits = 1,
  disabled,
  hint,
}: {
  label: string
  value: number
  onChange: (value: number) => void
  min: number
  max: number
  step?: number
  unit?: string
  digits?: number
  disabled?: boolean
  hint?: string
}) {
  const id = useId()
  const [text, setText] = useState(() => fmt(value, digits))
  const focused = useRef(false)
  useEffect(() => {
    if (!focused.current) setText(fmt(value, digits))
  }, [value, digits])

  const commit = (raw: string) => {
    const n = Number(raw)
    if (!Number.isFinite(n)) {
      setText(fmt(value, digits))
      return
    }
    onChange(Math.min(max, Math.max(min, n)))
  }

  return (
    <div className="field" title={hint}>
      <div className="field-label">
        <span>{label}</span>
        {unit ? <span className="unit">{unit}</span> : null}
      </div>
      <div className="range-row">
        <input
          id={`${id}-range`}
          name={`${label}-range`}
          className="range"
          type="range"
          min={min}
          max={max}
          step={step}
          value={Number.isFinite(value) ? value : min}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-label={label}
        />
        <input
          id={`${id}-number`}
          name={`${label}-number`}
          className="num"
          type="number"
          min={min}
          max={max}
          step={step}
          value={text}
          disabled={disabled}
          onFocus={() => {
            focused.current = true
          }}
          onChange={(e) => {
            setText(e.target.value)
            if (e.target.value.trim() !== '' && Number.isFinite(Number(e.target.value))) commit(e.target.value)
          }}
          onBlur={(e) => {
            focused.current = false
            commit(e.target.value)
            setText(fmt(Math.min(max, Math.max(min, Number(e.target.value) || value)), digits))
          }}
          aria-label={`${label} numeric`}
        />
      </div>
    </div>
  )
}

export function NumberField({
  label,
  value,
  onChange,
  min = -100000,
  max = 100000,
  step = 1,
  unit,
  digits = 1,
  disabled,
}: {
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
  unit?: string
  digits?: number
  disabled?: boolean
}) {
  const id = useId()
  const [text, setText] = useState(() => fmt(value, digits))
  const focused = useRef(false)
  useEffect(() => {
    if (!focused.current) setText(fmt(value, digits))
  }, [value, digits])
  const commit = (raw: string) => {
    const n = Number(raw)
    if (!Number.isFinite(n)) {
      setText(fmt(value, digits))
      return
    }
    onChange(Math.min(max, Math.max(min, n)))
  }
  return (
    <div className="field">
      <div className="field-label">
        <span>{label}</span>
        {unit ? <span className="unit">{unit}</span> : null}
      </div>
      <div className="num-wrap">
        <input
          id={id}
          name={label}
          className={`num${unit ? '' : ' no-unit'}`}
          type="number"
          min={min}
          max={max}
          step={step}
          value={text}
          disabled={disabled}
          onFocus={() => {
            focused.current = true
          }}
          onChange={(e) => {
            setText(e.target.value)
            if (e.target.value.trim() !== '' && Number.isFinite(Number(e.target.value))) commit(e.target.value)
          }}
          onBlur={(e) => {
            focused.current = false
            commit(e.target.value)
            setText(fmt(Math.min(max, Math.max(min, Number(e.target.value) || value)), digits))
          }}
          aria-label={label}
        />
        {unit ? <span className="num-unit">{unit}</span> : null}
      </div>
    </div>
  )
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  maxLength = 60,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  maxLength?: number
}) {
  const id = useId()
  return (
    <div className="field">
      <div className="field-label">
        <span>{label}</span>
      </div>
      <input
        id={id}
        name={label}
        className="num no-unit"
        aria-label={label}
        style={{ fontFamily: 'var(--font-sans)', fontSize: 10.5 }}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="field">
      <div className="field-label">
        <span>{label}</span>
      </div>
      <select
        id={id}
        name={label}
        className="num"
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}

export function ColorField({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="field">
      <div className="field-label">
        <span>{label}</span>
        <span className="unit">{value.toUpperCase()}</span>
      </div>
      <input
        id={id}
        name={label}
        className="swatch"
        type="color"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
      />
    </div>
  )
}

export function Toggle({
  label,
  checked,
  onChange,
  hint,
  disabled,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  hint?: string
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="switch-row" title={hint}>
      <label className="switch-label" htmlFor={id}>
        {label}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={`switch${checked ? ' is-on' : ''}`}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      />
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  label?: string
}) {
  return (
    <div className="field">
      {label ? (
        <div className="field-label">
          <span>{label}</span>
        </div>
      ) : null}
      <div className="seg-row">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            className={value === o.value ? 'is-active' : ''}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function Section({
  title,
  children,
  action,
}: {
  title: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <section className="panel-block">
      <header className="panel-block-head">
        <span>{title}</span>
        {action}
      </header>
      <div className="panel-block-body">{children}</div>
    </section>
  )
}

export function Readout({
  label,
  value,
  accent,
  title,
}: {
  label: string
  value: ReactNode
  accent?: string
  title?: string
}) {
  return (
    <div className="material-readout" title={title}>
      <span>{label}</span>
      <strong style={{ color: accent ?? 'var(--text-2)', fontWeight: 500 }}>{value}</strong>
    </div>
  )
}

export function IconAction({
  label,
  onClick,
  children,
  danger,
  disabled,
}: {
  label: string
  onClick: () => void
  children: ReactNode
  danger?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className={`icon-action${danger ? ' is-danger' : ''}`}
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  )
}

export function Tabs<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <div className="inspector-tabs">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={`inspector-tab${value === o.value ? ' is-active' : ''}`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
