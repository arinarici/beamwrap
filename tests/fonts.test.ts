import { describe, expect, it } from 'vitest'
import { familiesOf, styleLike } from '../src/shared/fonts'

const font = (family: string, style: string) => ({ family, style, postscriptName: `${family}-${style}`.replaceAll(' ', '') })
const families = familiesOf([
  font('Zed', 'Regular'),
  ...['Bold', 'Bold Italic', 'Extra Bold', 'Heavy', 'Italic', 'Light', 'Regular', 'Semi Bold', 'Ultra Light'].map((s) => font('Able', s)),
  font('Able', 'Bold')
])

describe('fonts', () => {
  it('sorts families by name and styles from light to heavy, each once', () => {
    expect(families.map((f) => f.name)).toEqual(['Able', 'Zed'])
    expect(families[0].styles.map((s) => s.name)).toEqual([
      'Ultra Light', 'Light', 'Regular', 'Italic', 'Semi Bold', 'Bold', 'Bold Italic', 'Extra Bold', 'Heavy'
    ])
  })
  it('finds the style that comes closest', () => {
    const [able, zed] = families
    expect(styleLike(able, 'Bold')).toEqual({ name: 'Bold', face: 'Able-Bold' })
    expect(styleLike(able, 'Black Oblique').name).toBe('Heavy')
    expect(styleLike(able, 'Oblique').name).toBe('Italic')
    expect(styleLike(zed, 'Bold').name).toBe('Regular')
  })
})
