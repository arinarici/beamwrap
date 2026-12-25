/** Where new versions are published. */
export const REPO = 'arinarici/projection-mapper'
export const CREATOR = 'arinarici'

export interface Installer {
  name: string
  url: string
  size: number
  sha256?: string
}

export interface Release {
  version: string
  /** The installer for this kind of Mac, or null when that release has none. */
  installer: Installer | null
}

/** Whether version `a` comes after version `b`, both like 0.8.9. */
export function isNewer(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number))
  const i = x.findIndex((n, i) => n !== (y[i] ?? 0))
  return i >= 0 && x[i] > (y[i] ?? 0)
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

/** Reads what GitHub says about the latest release. */
export function readRelease(answer: unknown, arch: string): Release {
  const tag = isObject(answer) && typeof answer.tag_name === 'string' ? answer.tag_name.replace(/^v/, '') : ''
  if (!isObject(answer) || !/^\d+(\.\d+)+$/.test(tag)) throw new Error('Not a release')
  const assets = Array.isArray(answer.assets) ? answer.assets.filter(isObject) : []
  const found = assets.find((a) => typeof a.name === 'string' && a.name.endsWith(`-${arch}.dmg`))
  const url = String(found?.browser_download_url ?? '')
  if (!found || !url.startsWith(`https://github.com/${REPO}/`)) return { version: tag, installer: null }
  const [, sha256] = /^sha256:([0-9a-f]{64})$/.exec(String(found.digest)) ?? []
  return { version: tag, installer: { name: String(found.name).replace(/[/\\:]/g, '-'), url, size: Number(found.size) || 0, sha256 } }
}
