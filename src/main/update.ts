import { join } from 'node:path'
import { app, net, shell } from 'electron'
import { REPO, isNewer, readRelease } from '../shared/update'
import type { Installer } from '../shared/update'
import type { UpdateStatus } from '../shared/types'
import { download } from './download'

let status: UpdateStatus = { state: 'unknown' }
let installer: Installer | null = null

export const updateStatus = (): UpdateStatus => status

/** Asks GitHub for the latest version. Only ever called by a click. */
export async function checkForUpdate(notify: (s: UpdateStatus) => void): Promise<void> {
  if (status.state === 'checking' || status.state === 'downloading') return
  const set = (s: UpdateStatus): void => notify((status = s))
  set({ state: 'checking' })
  installer = null
  try {
    const response = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' }
    })
    if (response.status === 404) return set({ state: 'none' })
    if (!response.ok) throw new Error(`Server answered ${response.status}`)
    const release = readRelease(await response.json(), process.arch)
    if (!isNewer(release.version, app.getVersion())) return set({ state: 'current' })
    installer = release.installer
    set({ state: 'available', version: release.version, canDownload: installer !== null })
  } catch {
    set({ state: 'failed', while: 'checking' })
  }
}

/** Puts the new installer in Downloads and opens it. The app is not signed, so it cannot replace itself. */
export async function downloadUpdate(notify: (s: UpdateStatus) => void): Promise<void> {
  if (status.state !== 'available' || !installer) return
  const { version } = status
  const { name, url, size, sha256 } = installer
  const set = (s: UpdateStatus): void => notify((status = s))
  let received = 0
  let lastNotice = 0
  set({ state: 'downloading', received, total: size })
  try {
    const target = join(app.getPath('downloads'), name)
    await download(url, target, sha256, (count) => {
      received += count
      if (Date.now() - lastNotice < 100) return
      lastNotice = Date.now()
      set({ state: 'downloading', received, total: size })
    })
    const problem = await shell.openPath(target)
    if (problem) throw new Error(problem)
    set({ state: 'opened', version })
  } catch {
    set({ state: 'failed', while: 'downloading' })
  }
}
