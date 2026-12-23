import type { Item } from './content'
import type { Quad } from './geometry'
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

export interface MaskInfo {
  id: string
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
  /** Own alignment, or null to follow the shared one. */
  own: Surface | null
  /** What it shows, in order. Empty shows the mask's color. */
  items: Item[]
}

export interface SceneMask extends MaskInfo {
  /** Where the content's corners go in the photo. Null while the mask is empty. */
  frame: Quad | null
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
  | { type: 'mask'; id: string; width: number; height: number; distance: Float32Array }
  | { type: 'image'; id: string; data: Uint8Array }
  | { type: 'scene'; scene: Scene }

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

export type MenuCommand = 'new' | 'open' | 'save' | 'saveAs' | 'undo' | 'redo'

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
  modelStatus(): Promise<ModelStatus>
  downloadModel(): Promise<void>
  onModelStatus(fn: (s: ModelStatus) => void): () => void
  openProject(): Promise<{ name: string; text: string } | null>
  /** Resolves to the file name, or null when cancelled. */
  saveProject(text: string, saveAs: boolean): Promise<string | null>
  forgetProjectPath(): Promise<void>
  confirmDiscard(): Promise<boolean>
  autosave(text: string): Promise<void>
  loadAutosave(): Promise<string | null>
  onMenu(fn: (c: MenuCommand) => void): () => void
  outputStatus(): Promise<OutputStatus>
  openOutput(displayId: number | null): Promise<void>
  closeOutput(): Promise<void>
  onOutputStatus(fn: (s: OutputStatus) => void): () => void
  sendToOutput(m: ToOutput): void
  onFromOutput(fn: (m: FromOutput) => void): () => void
  sendToControl(m: FromOutput): void
  onToOutput(fn: (m: ToOutput) => void): () => void
}
