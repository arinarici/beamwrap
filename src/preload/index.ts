import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { Api } from '../shared/types'

function listen<T>(channel: string) {
  return (fn: (value: T) => void): (() => void) => {
    const handler = (_e: unknown, value: T): void => fn(value)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.off(channel, handler)
  }
}

const api: Api = {
  choosePhoto: () => ipcRenderer.invoke('photo:choose'),
  readPhoto: (file) => ipcRenderer.invoke('photo:read', webUtils.getPathForFile(file)),
  chooseVideo: () => ipcRenderer.invoke('video:choose'),
  videoFile: (file) => ({ path: webUtils.getPathForFile(file), name: file.name }),
  modelStatus: (name) => ipcRenderer.invoke('model:status', name),
  downloadModel: (name) => ipcRenderer.invoke('model:download', name),
  onModelStatus: listen('model:status'),
  savePicture: (name, data) => ipcRenderer.invoke('picture:save', name, data),
  openProject: () => ipcRenderer.invoke('project:open'),
  saveProject: (text, saveAs) => ipcRenderer.invoke('project:save', text, saveAs),
  forgetProjectPath: () => ipcRenderer.invoke('project:forget'),
  confirmDiscard: () => ipcRenderer.invoke('project:confirmDiscard'),
  autosave: (text) => ipcRenderer.invoke('project:autosave', text),
  unwritten: (pending) => ipcRenderer.send('project:unwritten', pending),
  onQuit: listen('quit'),
  loadShaders: () => ipcRenderer.invoke('shaders:load'),
  saveShaders: (text) => ipcRenderer.invoke('shaders:save', text),
  loadAutosave: () => ipcRenderer.invoke('project:loadAutosave'),
  onMenu: listen('menu'),
  version: () => ipcRenderer.invoke('version'),
  updateStatus: () => ipcRenderer.invoke('update:status'),
  checkForUpdate: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  onUpdateStatus: listen('update:status'),
  canHearMac: () => ipcRenderer.invoke('sound:canHearMac'),
  askMicrophone: () => ipcRenderer.invoke('sound:askMicrophone'),
  openSoundSettings: (source) => ipcRenderer.invoke('sound:settings', source),
  outputStatus: () => ipcRenderer.invoke('output:status'),
  openOutput: (id) => ipcRenderer.invoke('output:open', id),
  closeOutput: () => ipcRenderer.invoke('output:close'),
  onOutputStatus: listen('output:status'),
  sendToOutput: (m) => ipcRenderer.send('to-output', m),
  onFromOutput: listen('from-output'),
  sendToControl: (m) => ipcRenderer.send('from-output', m),
  onToOutput: listen('to-output')
}

contextBridge.exposeInMainWorld('api', api)
