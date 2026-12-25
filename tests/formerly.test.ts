import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { adoptOldFiles } from '../src/main/formerly'

let root: string, from: string, to: string
const put = (dir: string, name: string, text: string): void => {
  mkdirSync(join(dir, name, '..'), { recursive: true })
  writeFileSync(join(dir, name), text)
}
const read = (dir: string, name: string): string => readFileSync(join(dir, name), 'utf8')

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'formerly-'))
  from = join(root, 'old')
  to = join(root, 'new')
  mkdirSync(to)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('files from under the old name', () => {
  it('takes over the work, the effects and the models, and leaves the old folder alone', () => {
    put(from, 'autosave.pmap', 'work')
    put(from, 'effects.json', 'effects')
    put(from, 'models/a/b.onnx', 'model')
    put(from, 'Cookies', 'not ours')
    adoptOldFiles(from, to)
    expect(readdirSync(to).sort()).toEqual(['autosave.pmap', 'effects.json', 'models'])
    expect(read(to, 'models/a/b.onnx')).toBe('model')
    expect(read(from, 'autosave.pmap')).toBe('work')
  })
  it('never touches work that is there already', () => {
    put(from, 'autosave.pmap', 'old work')
    put(from, 'effects.json', 'old effects')
    put(to, 'autosave.pmap', 'new work')
    adoptOldFiles(from, to)
    expect(readdirSync(to)).toEqual(['autosave.pmap'])
    expect(read(to, 'autosave.pmap')).toBe('new work')
  })
  it('does nothing where there was no old version', () => {
    adoptOldFiles(from, to)
    expect(readdirSync(to)).toEqual([])
  })
})
