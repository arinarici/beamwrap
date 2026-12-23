interface Props {
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  onChange: (v: number) => void
}

export function Slider({ label, value, min, max, step = 1, unit = 'px', onChange }: Props): React.JSX.Element {
  return (
    <label className="slider">
      <span>{label}</span>
      <output>
        {Number(value.toPrecision(4))}
        {unit === '%' || unit === '°' ? unit : unit && ` ${unit}`}
      </output>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}
