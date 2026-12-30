import type { Aligned } from './align'
import type { Quad } from './geometry'
import type { Member } from './group'
import type { DistanceField } from './mask'
import type { ModelName } from './models'
import type { Lamp } from './react'
import type { Relief } from './relief'
import type { Shader } from './shader'
import type { Shape } from './shape'
import type { PointId, Size, Surface } from './surface'

export interface Click {
  x: number
  y: number
  /** true adds what was clicked, false removes it. */
  add: boolean
}

/** Which of the AI's three guesses to use. */
export type GuessSize = 'auto' | 'small' | 'medium' | 'large'

/** What a split-off mask was part of, so that the parts can become one again. */
export interface Part {
  of: string
  name: string
  color: string
  /** The outline before the split, when it was a plain four-cornered shape. */
  outline: Shape | null
  /** How far its edge was grown before the split, when the parts have a gap between them. */
  grow?: number
  /** Set when a part was split again. */
  parent: Part | null
}

export interface MaskInfo extends Aligned, Member {
  name: string
  color: string
  visible: boolean
  /** Pixels in the photo; negative shrinks. */
  grow: number
  feather: number
  clicks: Click[]
  guess: GuessSize
  /** Drawn outlines, kept as points so they can be edited later. */
  shapes: Shape[]
  part: Part | null
  /** Whether the masks behind show through the dark parts of what this one shows. */
  through: boolean
}

/** Here `items` is all it shows: its own content or its group's. Empty shows the mask's color. */
export interface SceneMask extends MaskInfo {
  /** Where the content's corners go in the photo. Null while the mask is empty. */
  frame: Quad | null
  /** How the music lights it. Null while it does not react. */
  lamp: Lamp | null
}

export type Mode = 'align' | 'show'

/** Everything the projector needs to draw, except photo and mask pixels. */
export interface Scene {
  photo: Size | null
  masks: SceneMask[]
  shared: Surface | null
  mode: Mode
  photoOpacity: number
  /** Mask whose own alignment is being edited, or null for the shared one. */
  activeMaskId: string | null
  selected: PointId | null
  /** Clock time in seconds when the sequences began. Both windows count from it. */
  startedAt: number
  /** Item kept on screen while it is being edited. */
  hold: string | null
}

/** Control panel to projector. */
export type ToOutput =
  | { type: 'photo'; data: Uint8Array | null }
  | { type: 'mask'; id: string; field: DistanceField }
  | { type: 'image'; id: string; data: Uint8Array }
  | { type: 'relief'; id: string; relief: Relief }
  | { type: 'shader'; id: string; shader: Shader }
  | { type: 'scene'; scene: Scene }
  /** How loud each band is, many times a second. Null while nothing listens. */
  | { type: 'sound'; levels: number[] | null }

/** Projector to control panel. */
export type FromOutput =
  | { type: 'ready' }
  | { type: 'select'; id: PointId | null }
  | { type: 'move'; id: PointId; x: number; y: number; phase: DragPhase }
  | { type: 'key'; key: string; shift: boolean }

export type DragPhase = 'start' | 'move' | 'end'

export interface DisplayInfo {
  id: number
  label: string
  width: number
  height: number
  isMain: boolean
}

export interface OutputStatus {
  open: boolean
  /** Set when fullscreen on a display; null for the preview window. */
  displayId: number | null
  size: Size
  displays: DisplayInfo[]
}

export type ModelStatus =
  | { state: 'missing' }
  | { state: 'downloading'; received: number; total: number }
  | { state: 'ready' }
  | { state: 'error'; message: string }

export type UpdateStatus =
  | { state: 'unknown' }
  | { state: 'checking' }
  /** Nothing is published yet. */
  | { state: 'none' }
  | { state: 'current' }
  | { state: 'available'; version: string; canDownload: boolean }
  | { state: 'downloading'; received: number; total: number }
  | { state: 'opened'; version: string }
  | { state: 'failed'; while: 'checking' | 'downloading' }

/** Where the music comes from: whatever this Mac plays, or the room. */
export type SoundSource = 'mac' | 'microphone'

export type MenuCommand = 'new' | 'open' | 'save' | 'saveAs' | 'undo' | 'redo' | 'about' | 'update'

export interface LoadedPhoto {
  name: string
  data: Uint8Array
}

export interface ChosenVideo {
  path: string
  name: string
}

export interface Api {
  choosePhoto(): Promise<LoadedPhoto | null>
  readPhoto(file: File): Promise<LoadedPhoto>
  chooseVideo(): Promise<ChosenVideo | null>
  videoFile(file: File): ChosenVideo
  modelStatus(name: ModelName): Promise<ModelStatus>
  /** Resolves when it has ended, well or not. The status tells which. */
  downloadModel(name: ModelName): Promise<void>
  onModelStatus(fn: (s: { name: ModelName; status: ModelStatus }) => void): () => void
  /** Asks where to put a picture. Resolves to whether it was saved. */
  savePicture(name: string, data: Uint8Array): Promise<boolean>
  openProject(): Promise<{ name: string; text: string } | null>
  /** Resolves to the file name, or null when cancelled. */
  saveProject(text: string, saveAs: boolean): Promise<string | null>
  forgetProjectPath(): Promise<void>
  confirmDiscard(): Promise<boolean>
  autosave(text: string): Promise<void>
  /** Says whether there are changes that autosave has not written yet. Quitting waits for them. */
  unwritten(pending: boolean): void
  onQuit(fn: () => void): () => void
  loadAutosave(): Promise<string | null>
  /** The effects someone brought in, kept for all projects. */
  loadShaders(): Promise<string | null>
  saveShaders(text: string): Promise<void>
  onMenu(fn: (c: MenuCommand) => void): () => void
  version(): Promise<string>
  updateStatus(): Promise<UpdateStatus>
  checkForUpdate(): Promise<void>
  downloadUpdate(): Promise<void>
  onUpdateStatus(fn: (s: UpdateStatus) => void): () => void
  /** Whether this version of macOS lets the app hear what other apps play. */
  canHearMac(): Promise<boolean>
  /** Resolves to whether the microphone may be used. macOS asks the first time. */
  askMicrophone(): Promise<boolean>
  /** Opens System Settings where the permission for this source is. */
  openSoundSettings(source: SoundSource): Promise<void>
  outputStatus(): Promise<OutputStatus>
  openOutput(displayId: number | null): Promise<void>
  closeOutput(): Promise<void>
  onOutputStatus(fn: (s: OutputStatus) => void): () => void
  sendToOutput(m: ToOutput): void
  onFromOutput(fn: (m: FromOutput) => void): () => void
  sendToControl(m: FromOutput): void
  onToOutput(fn: (m: ToOutput) => void): () => void
}
