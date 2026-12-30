import { ipcMain, session, shell, systemPreferences } from 'electron'
import type { BrowserWindow } from 'electron'
import type { SoundSource } from '../shared/types'
import { isNewer } from '../shared/update'

/** Before this version, macOS lets no app hear the others without recording the screen. */
const canHearMac = process.platform !== 'darwin' || !isNewer('14.2', process.getSystemVersion())

const SETTINGS: Record<SoundSource, string> = { mac: 'Privacy_AudioCapture', microphone: 'Privacy_Microphone' }

/** Lets the control panel, and nothing else, hear what this Mac plays. */
export function serveSound(control: () => BrowserWindow | null): void {
  session.defaultSession.setDisplayMediaRequestHandler(({ frame }, callback) => {
    if (!frame || frame !== control()?.webContents.mainFrame) return callback(null)
    // Sound only comes together with a picture. A picture of the app itself needs no permission, one of the screen would.
    callback({ video: frame, audio: 'loopback' })
  })
  ipcMain.handle('sound:canHearMac', () => canHearMac)
  ipcMain.handle('sound:askMicrophone', () => process.platform !== 'darwin' || systemPreferences.askForMediaAccess('microphone'))
  ipcMain.handle('sound:settings', (_e, source: SoundSource) =>
    shell.openExternal(`x-apple.systempreferences:com.apple.preference.security?${SETTINGS[source]}`)
  )
}
