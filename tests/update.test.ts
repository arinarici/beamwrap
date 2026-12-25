import { describe, expect, it } from 'vitest'
import { REPO, isNewer, readRelease } from '../src/shared/update'

const asset = (name: string, more = {}): object => ({
  name,
  size: 128e6,
  browser_download_url: `https://github.com/${REPO}/releases/download/v0.9.0/${name}`,
  digest: `sha256:${'ab'.repeat(32)}`,
  ...more
})

describe('versions', () => {
  it('compares numbers, not letters', () => {
    expect(isNewer('0.8.10', '0.8.9')).toBe(true)
    expect(isNewer('0.8.9', '0.8.10')).toBe(false)
    expect(isNewer('1.0.0', '0.9.9')).toBe(true)
    expect(isNewer('0.8.9', '0.8.9')).toBe(false)
  })
  it('takes missing numbers as zero', () => {
    expect(isNewer('0.9', '0.8.9')).toBe(true)
    expect(isNewer('0.9', '0.9.0')).toBe(false)
    expect(isNewer('0.9.1', '0.9')).toBe(true)
    expect(isNewer('0.9.0', '0.9')).toBe(false)
  })
})

describe('releases', () => {
  it('finds the installer for this kind of Mac', () => {
    const release = readRelease({ tag_name: 'v0.9.0', assets: [asset('App-0.9.0-x64.dmg'), asset('App-0.9.0-arm64.dmg.blockmap'), asset('App-0.9.0-arm64.dmg')] }, 'arm64')
    expect(release.version).toBe('0.9.0')
    expect(release.installer).toMatchObject({ name: 'App-0.9.0-arm64.dmg', size: 128e6, sha256: 'ab'.repeat(32) })
  })
  it('has no installer when there is none for this Mac, or it comes from elsewhere', () => {
    expect(readRelease({ tag_name: '0.9.0', assets: [asset('App-0.9.0-x64.dmg')] }, 'arm64').installer).toBeNull()
    expect(readRelease({ tag_name: '0.9.0', assets: [asset('App-arm64.dmg', { browser_download_url: 'https://example.com/App-arm64.dmg' })] }, 'arm64').installer).toBeNull()
    expect(readRelease({ tag_name: '0.9.0' }, 'arm64').installer).toBeNull()
  })
  it('never lets a name lead to another folder', () => {
    expect(readRelease({ tag_name: '0.9.0', assets: [asset('../../x-arm64.dmg')] }, 'arm64').installer?.name).toBe('..-..-x-arm64.dmg')
  })
  it('turns away anything else', () => {
    for (const answer of [null, {}, { message: 'Not Found' }, { tag_name: 'nightly' }]) expect(() => readRelease(answer, 'arm64')).toThrow()
  })
})
