/** A few options side by side, one of them picked. */
export function Choice<T extends string>({ label, options, names, value, onChange, disabled = [], columns }: {
  label: string
  options: T[]
  names: Record<T, string>
  /** Null when none of them is the whole truth. */
  value: T | null
  onChange: (v: T) => void
  disabled?: T[]
  /** Puts them in rows of this many. */
  columns?: number
}): React.JSX.Element {
  return (
    <div className="field">
      <span>{label}</span>
      <div
        className={columns ? 'segmented rows' : 'segmented'}
        style={columns ? { gridTemplateColumns: `repeat(${columns}, 1fr)` } : undefined}
        role="group"
        aria-label={label}
      >
        {options.map((o) => (
          <button key={o} aria-pressed={o === value} disabled={disabled.includes(o)} onClick={() => onChange(o)}>
            {names[o]}
          </button>
        ))}
      </div>
    </div>
  )
}
