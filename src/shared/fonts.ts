/** One style of a font installed on this Mac, as the browser reports it. */
export interface FontData {
  family: string
  style: string
  /** Names exactly this style. */
  postscriptName: string
}

export interface FontStyle {
  name: string
  face: string
}

export interface Family {
  name: string
  /** From light to heavy. */
  styles: FontStyle[]
}

/** The first that fits counts, so "Extra Bold" has to come before "Bold". */
const WEIGHTS: [RegExp, number][] = [
  [/thin|hairline/i, 0], [/(ultra|extra) ?light/i, 1], [/light/i, 2], [/medium/i, 4], [/semi|demi/i, 5],
  [/(ultra|extra) ?bold/i, 7], [/bold/i, 6], [/heavy|black/i, 8]
]
const weightOf = (style: string): number => WEIGHTS.find(([word]) => word.test(style))?.[1] ?? 3
const leans = (style: string): boolean => /italic|oblique/i.test(style)

export function familiesOf(fonts: FontData[]): Family[] {
  const families = new Map<string, FontStyle[]>()
  for (const { family, style, postscriptName: face } of fonts) {
    const styles = families.get(family) ?? []
    families.set(family, styles)
    if (!styles.some((s) => s.name === style)) styles.push({ name: style, face })
  }
  const order = (a: FontStyle, b: FontStyle): number =>
    weightOf(a.name) - weightOf(b.name) || Number(leans(a.name)) - Number(leans(b.name)) || a.name.length - b.name.length
  return [...families]
    .map(([name, styles]) => ({ name, styles: styles.sort(order) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** The style called `wanted`, or else the one that looks most like it. */
export function styleLike({ styles }: Family, wanted: string): FontStyle {
  const distance = (s: FontStyle): number =>
    s.name === wanted ? -1 : Math.abs(weightOf(s.name) - weightOf(wanted)) + (leans(s.name) === leans(wanted) ? 0 : 0.5)
  return styles.reduce((best, s) => (distance(s) < distance(best) ? s : best))
}
