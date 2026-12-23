/** Every word the user sees. To add a language, add an object with the same shape. */
const en = {
  appName: 'Projection Mapper',
  untitled: 'Untitled',
  unsaved: 'Not saved to a file yet',
  steps: { photo: 'Photo', mask: 'Mask', align: 'Align' },
  photo: {
    title: 'Drop a photo here',
    hint: 'Photograph the wall or object from where the projector stands, so both see it the same way. Only what the projector\u2019s light reaches can be mapped.',
    choose: 'Choose photo…',
    openProject: 'Open a project…',
    replaceTitle: 'Your photo',
    replaceHint: 'Choosing another photo removes the masks you made on this one.',
    replace: 'Choose another photo…',
    next: 'Next: make a mask'
  },
  model: {
    downloading: 'Downloading the smart selector, needed once',
    progress: (done: number, total: number): string => `${done} of ${total} MB`,
    failed: 'The smart selector could not be downloaded. Check your internet connection. Brush and Shape work without it.',
    retry: 'Try again',
    waiting: 'Smart selection is ready when the download finishes. Brush and Shape work now.'
  },
  tools: {
    add: 'Click to select',
    remove: 'Click to remove',
    brush: 'Brush',
    erase: 'Eraser',
    shape: 'Shape'
  },
  toolHints: {
    add: 'Click the object. Click again on any part that was missed.',
    remove: 'Click any part that should not be selected.',
    brush: 'Paint over parts to add them.',
    erase: 'Paint over parts to take them away.',
    shape: 'Click for a corner, or hold and drag for a curve. Click the first point to finish.',
    shapeEdit: 'Drag points to move them. Drag a line to bend it, click a line to add a point. Click outside to draw another shape.'
  },
  mask: {
    list: 'Masks',
    add: 'New mask',
    name: (n: number): string => `Mask ${n}`,
    empty: 'Click the object in your photo to make the first mask.',
    hide: 'Hide mask',
    show: 'Show mask',
    remove: 'Delete mask',
    rename: 'Mask name',
    color: 'Color',
    brushSize: 'Brush size',
    guess: 'Selection size',
    guesses: { auto: 'Auto', small: 'Small', medium: 'Medium', large: 'Large' },
    grow: 'Grow or shrink edge',
    feather: 'Soften edge',
    editShape: 'Edit shape',
    point: 'Point',
    corner: 'Corner',
    curve: 'Curve',
    deletePoint: 'Delete point',
    deleteShape: 'Delete shape',
    clear: 'Clear this mask',
    preparing: 'Reading the photo…',
    selecting: 'Selecting…',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    zoomFit: 'Fit',
    next: 'Next: align it'
  },
  align: {
    projector: 'Projector',
    projectorHint: 'Drag points 1 to 4 to the same corners in real life.',
    photo: 'Photo',
    photoHint: 'This shows which corner is which. Move a point here if another spot is easier to find.',
    pointsToMask: 'Put points back on the mask',
    target: 'What to align',
    shared: 'Everything together',
    grid: 'Bend grid',
    gridHint: 'For curved or uneven surfaces. Line up the four corners first.',
    gridOff: 'Off',
    photoOpacity: 'Photo brightness',
    own: 'Align this mask on its own',
    ownHint: 'For an object at a different depth, like a box in front of the wall.',
    follow: 'Follow the shared alignment',
    reset: 'Start alignment over',
    nudge: 'Arrow keys move the selected point by 1 pixel. Hold Shift for 10.',
    noMask: 'Make a mask first, then come back to align it.',
    backToMask: 'Go to Mask'
  },
  output: {
    start: (name: string): string => `Project on ${name}`,
    preview: 'Open preview window',
    stop: 'Stop projecting',
    none: 'No projector found. Connect it, and set your Mac to extend the display instead of mirroring.',
    align: 'Align mode',
    show: 'Show mode',
    toggle: 'Space'
  },
  errors: {
    photo: 'That file could not be opened as a photo. Try a JPG, PNG or HEIC.',
    project: 'That file is not a project this version can open.',
    save: 'The project could not be saved. Try another folder.',
    segment: 'The smart selector stopped working. Use Brush or Shape, or restart the app.'
  },
  undo: 'Undo',
  redo: 'Redo',
  save: 'Save',
  dismiss: 'Dismiss'
}

export const t = en
