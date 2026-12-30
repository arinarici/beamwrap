import { join, normalize, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { BrowserWindow, Menu, app, dialog, ipcMain, net, powerSaveBlocker, protocol, screen, shell } from 'electron'
import type { Display, MenuItemConstructorOptions } from 'electron'
import type { ModelName } from '../shared/models'
import type { DisplayInfo, MenuCommand, OutputStatus, UpdateStatus } from '../shared/types'
import * as files from './files'
import { OLD_NAME, adoptOldFiles } from './formerly'
import { serveVideo } from './media'
import { downloadModel, modelStatus, serveModel } from './models'
import { serveSound } from './sound'
import { checkForUpdate, downloadUpdate, updateStatus } from './update'

const DEV_URL = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL']
const rendererRoot = join(import.meta.dirname, '../renderer')

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' blob:",
  "worker-src 'self' blob:",
  "connect-src 'self' models: media: blob: data:",
  "img-src 'self' blob: data:",
  "media-src 'self' media:",
  "style-src 'self' 'unsafe-inline'"
].join('; ')

// A shader that is too much for the graphics card ends every picture. This lets them come back.
app.commandLine.appendSwitch('disable-domain-blocking-for-3d-apis')

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } },
  { scheme: 'models', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
  { scheme: 'media', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }
])

let control: BrowserWindow | null = null
let output: BrowserWindow | null = null
let outputDisplayId: number | null = null
let sleepBlocker: number | null = null
/** Changes that autosave has not written yet. */
let unwritten = false
/** Closing, as soon as they are. */
let leaving: NodeJS.Timeout | null = null

async function serveApp(request: Request): Promise<Response> {
  const path = normalize(join(rendererRoot, decodeURIComponent(new URL(request.url).pathname)))
  if (!path.startsWith(rendererRoot + sep)) return new Response(null, { status: 404 })
  try {
    const file = await net.fetch(pathToFileURL(path).toString())
    const headers = new Headers(file.headers)
    headers.set('Content-Security-Policy', CSP)
    if (path.endsWith('.mjs')) headers.set('Content-Type', 'text/javascript')
    if (path.endsWith('.wasm')) headers.set('Content-Type', 'application/wasm')
    return new Response(file.body, { headers })
  } catch {
    return new Response(null, { status: 404 })
  }
}

function load(win: BrowserWindow, page: string): void {
  void win.loadURL(DEV_URL ? `${DEV_URL}/${page}` : `app://bundle/${page}`)
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
}

const webPreferences = {
  preload: join(import.meta.dirname, '../preload/index.cjs'),
  sandbox: true,
  contextIsolation: true,
  // The projector must keep drawing while the control panel is in front, and vice versa.
  backgroundThrottling: false
}

function createControl(): void {
  control = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 1040,
    minHeight: 700,
    backgroundColor: '#131418',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 22 },
    webPreferences
  })
  control.on('close', (e) => {
    if (!unwritten || !control || control.webContents.isCrashed()) return
    e.preventDefault()
    if (leaving) return
    control.webContents.send('quit')
    // Never keep the app open over this, whatever goes wrong.
    leaving = setTimeout(() => control?.destroy(), 3000)
  })
  control.on('closed', () => {
    control = null
    unwritten = false
    if (leaving) clearTimeout(leaving)
    leaving = null
    output?.close()
  })
  load(control, 'index.html')
}

const pixelSize = (d: Display): { width: number; height: number } => ({
  width: Math.round(d.size.width * d.scaleFactor),
  height: Math.round(d.size.height * d.scaleFactor)
})

/** The first screen that is not the one with the menu bar. */
function findProjector(): Display | undefined {
  const main = screen.getPrimaryDisplay().id
  const others = screen.getAllDisplays().filter((d) => d.id !== main)
  return others.find((d) => !d.internal) ?? others[0]
}

function outputStatus(): OutputStatus {
  const main = screen.getPrimaryDisplay().id
  const displays: DisplayInfo[] = screen.getAllDisplays().map((d) => ({
    id: d.id,
    label: d.label || (d.internal ? 'Built-in display' : 'External display'),
    ...pixelSize(d),
    isMain: d.id === main
  }))
  const target = screen.getAllDisplays().find((d) => d.id === outputDisplayId) ?? findProjector()
  let size = target ? pixelSize(target) : { width: 1920, height: 1080 }
  if (output && outputDisplayId === null) {
    const [width, height] = output.getContentSize()
    const { scaleFactor } = screen.getDisplayMatching(output.getBounds())
    size = { width: Math.round(width * scaleFactor), height: Math.round(height * scaleFactor) }
  }
  return { open: output !== null, displayId: output ? outputDisplayId : null, size, displays }
}

const announceOutput = (): void => control?.webContents.send('output:status', outputStatus())

function closeOutput(): void {
  const win = output
  output = null
  outputDisplayId = null
  if (sleepBlocker !== null) powerSaveBlocker.stop(sleepBlocker)
  sleepBlocker = null
  if (win && !win.isDestroyed()) win.destroy()
  announceOutput()
}

function openOutput(displayId: number | null): void {
  closeOutput()
  const display = screen.getAllDisplays().find((d) => d.id === displayId)
  const win = display
    ? new BrowserWindow({
        ...display.bounds,
        frame: false,
        resizable: false,
        movable: false,
        hasShadow: false,
        roundedCorners: false,
        enableLargerThanScreen: true,
        backgroundColor: '#000000',
        show: false,
        webPreferences
      })
    : new BrowserWindow({
        width: 960,
        height: 540,
        useContentSize: true,
        title: 'Projector preview',
        backgroundColor: '#000000',
        show: false,
        webPreferences
      })
  output = win
  outputDisplayId = display?.id ?? null
  if (display) {
    // Above the menu bar, without a macOS fullscreen Space that would steal focus.
    win.setAlwaysOnTop(true, 'screen-saver')
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
    win.setBounds(display.bounds)
  } else {
    win.setAspectRatio(16 / 9)
    win.on('resize', announceOutput)
  }
  sleepBlocker = powerSaveBlocker.start('prevent-display-sleep')
  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) win.showInactive()
  })
  win.on('closed', () => {
    if (output === win) closeOutput()
  })
  load(win, 'output.html')
  announceOutput()
}

function onDisplaysChanged(): void {
  const known = screen.getAllDisplays()
  if (output && outputDisplayId !== null) {
    const display = known.find((d) => d.id === outputDisplayId)
    if (display) output.setBounds(display.bounds)
    else closeOutput()
  }
  announceOutput()
}

function buildMenu(): void {
  const item = (label: string, accelerator: string | undefined, command: MenuCommand): MenuItemConstructorOptions => ({
    label,
    accelerator,
    click: () => control?.webContents.send('menu', command)
  })
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: app.name,
        submenu: [
          item(`About ${app.name}`, undefined, 'about'),
          item('Check for Updates…', undefined, 'update'),
          { type: 'separator' },
          { role: 'services' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' }
        ]
      },
      {
        label: 'File',
        submenu: [
          item('New Project', 'Cmd+N', 'new'),
          item('Open…', 'Cmd+O', 'open'),
          { type: 'separator' },
          item('Save', 'Cmd+S', 'save'),
          item('Save As…', 'Shift+Cmd+S', 'saveAs'),
          { type: 'separator' },
          { role: 'close' }
        ]
      },
      {
        label: 'Edit',
        submenu: [
          item('Undo', 'Cmd+Z', 'undo'),
          item('Redo', 'Shift+Cmd+Z', 'redo'),
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' }
        ]
      },
      ...(DEV_URL ? [{ role: 'viewMenu' } as MenuItemConstructorOptions] : []),
      { role: 'windowMenu' }
    ])
  )
}

function registerIpc(): void {
  const parent = (): BrowserWindow => {
    if (!control) throw new Error('No control window')
    return control
  }
  ipcMain.handle('photo:choose', () => files.choosePhoto(parent()))
  ipcMain.handle('photo:read', (_e, path: string) => files.readPhoto(path))
  ipcMain.handle('video:choose', () => files.chooseVideo(parent()))
  ipcMain.handle('model:status', (_e, name: ModelName) => modelStatus(name))
  ipcMain.handle('model:download', (_e, name: ModelName) =>
    downloadModel(name, (status) => control?.webContents.send('model:status', { name, status }))
  )
  const announceUpdate = (status: UpdateStatus): void => control?.webContents.send('update:status', status)
  ipcMain.handle('version', () => app.getVersion())
  ipcMain.handle('update:status', () => updateStatus())
  ipcMain.handle('update:check', () => checkForUpdate(announceUpdate))
  ipcMain.handle('update:download', () => downloadUpdate(announceUpdate))
  ipcMain.handle('picture:save', (_e, name: string, data: Uint8Array) => files.savePicture(parent(), name, data))
  ipcMain.handle('project:open', () => files.openProject(parent()))
  ipcMain.handle('project:save', (_e, text: string, saveAs: boolean) => files.saveProject(parent(), text, saveAs))
  ipcMain.handle('project:forget', () => files.forgetProjectPath())
  ipcMain.handle('shaders:load', () => files.loadShaders())
  ipcMain.handle('shaders:save', (_e, text: string) => files.saveShaders(text))
  ipcMain.handle('project:autosave', (_e, text: string) => files.autosave(text))
  ipcMain.on('project:unwritten', (_e, pending: boolean) => {
    unwritten = pending
    if (leaving && !pending) control?.close()
  })
  ipcMain.handle('project:loadAutosave', () => files.loadAutosave())
  ipcMain.handle('project:confirmDiscard', async () => {
    const { response } = await dialog.showMessageBox(parent(), {
      type: 'warning',
      message: 'Leave this project without saving?',
      detail: 'Your latest changes are not saved to a file.',
      buttons: ['Leave Without Saving', 'Cancel'],
      defaultId: 1,
      cancelId: 1
    })
    return response === 0
  })
  ipcMain.handle('output:status', () => outputStatus())
  ipcMain.handle('output:open', (_e, displayId: number | null) => openOutput(displayId))
  ipcMain.handle('output:close', () => closeOutput())
  ipcMain.on('to-output', (_e, m) => output?.webContents.send('to-output', m))
  ipcMain.on('from-output', (_e, m) => control?.webContents.send('from-output', m))
}

if (!app.requestSingleInstanceLock()) app.quit()
app.on('second-instance', () => control?.show())
app.on('activate', () => {
  if (app.isReady() && !control) createControl()
})
app.on('window-all-closed', () => app.quit())

void app.whenReady().then(() => {
  // Not when it was told to use another folder, as the tests do.
  const ours = app.getPath('userData')
  if (ours === join(app.getPath('appData'), app.name)) adoptOldFiles(join(app.getPath('appData'), OLD_NAME), ours)
  protocol.handle('app', serveApp)
  protocol.handle('models', serveModel)
  protocol.handle('media', serveVideo)
  buildMenu()
  registerIpc()
  serveSound(() => control)
  createControl()
  screen.on('display-added', onDisplaysChanged)
  screen.on('display-removed', onDisplaysChanged)
  screen.on('display-metrics-changed', onDisplaysChanged)
})
