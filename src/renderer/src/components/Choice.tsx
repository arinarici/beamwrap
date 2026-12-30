/** A few options side by side, one of them picked. */
export function Choice<T extends string>({ label, options, names, value, onChange }: {
  label: string
  options: T[]
  names: Record<T, string>
  value: T
  onChange: (v: T) => void
}): React.JSX.Element {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="segmented" role="group" aria-label={label}>
        {options.map((o) => (
          <button key={o} aria-pressed={o === value} onClick={() => onChange(o)}>
            {names[o]}
          </button>
        ))}
      </div>
    </div>
  )
}
