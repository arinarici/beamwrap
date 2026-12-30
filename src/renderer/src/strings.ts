/** Every word the user sees. To add a language, add an object with the same shape. */
const en = {
  appName: 'Beamwrap',
  untitled: 'Untitled',
  unsaved: 'Not saved to a file yet',
  steps: { photo: 'Photo', mask: 'Mask', align: 'Align', content: 'Content' },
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
    downloading: {
      segment: 'Downloading the smart selector, needed once',
      depth: 'Downloading the depth reader, needed once'
    },
    progress: (done: number, total: number): string => `${done} of ${total} MB`,
    failed: {
      segment: 'The smart selector could not be downloaded. Check your internet connection. Brush and Shape work without it.',
      depth: 'The depth reader could not be downloaded. Check your internet connection. Only content that follows the surface needs it.'
    },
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
    none: 'Click a mask to select it, double-click a shape to edit it, or pick a tool above.',
    add: 'Click the object. Click again on any part that was missed.',
    remove: 'Click any part that should not be selected.',
    brush: 'Paint over parts to add them.',
    erase: 'Paint over parts to take them away.'
  },
  forms: { pen: 'Pen', rectangle: 'Rectangle', circle: 'Circle' },
  formHints: {
    pen: 'Click for a corner, or hold and drag for a curve. Click the first point to finish.',
    rectangle: 'Hold and drag from one corner to the opposite one. With Shift it becomes a square.',
    circle: 'Hold and drag across the object. With Shift it becomes perfectly round.'
  },
  shapeHint: (form: string): string =>
    `Drag it to move it, a corner to resize it, with Shift to stretch it, the round handle to turn it. ${form === 'pen' ? 'Click' : 'Drag'} outside to draw another.`,
  pointHint: 'Drag points or lines to change the shape, click a line to add a point. Click inside to resize or turn it.',
  mask: {
    list: 'Masks',
    add: 'New mask',
    name: (n: number): string => `Mask ${n}`,
    empty: 'Click the object in your photo to make the first mask.',
    hide: 'Hide mask',
    show: 'Show mask',
    remove: 'Delete mask',
    duplicate: 'Duplicate mask',
    copy: (name: string, n: number): string => `${name.replace(/ copy( \d+)?$/, '')} copy${n > 1 ? ` ${n}` : ''}`,
    order: 'The top one is in front. Drag to change that.',
    rename: 'Mask name',
    color: 'Color',
    brushSize: 'Brush size',
    guess: 'Selection size',
    guesses: { auto: 'Auto', small: 'Small', medium: 'Medium', large: 'Large' },
    grow: 'Grow or shrink edge',
    feather: 'Soften edge',
    editShape: 'Edit shape',
    done: 'Done',
    merge: 'Merge with…',
    mergeHint: 'Make this mask and another one into a single mask',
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
  group: {
    name: (n: number): string => `Group ${n}`,
    make: 'Group masks…',
    choose: 'Click the masks that belong together, here or in the photo.',
    confirm: (n: number): string => (n < 2 ? 'Choose two or more' : `Group these ${n}`),
    change: 'Choose its masks…',
    cancel: 'Cancel',
    ungroup: 'Ungroup',
    rename: 'Group name',
    open: (name: string): string => `Show the masks in ${name}`,
    close: (name: string): string => `Fold ${name}`,
    hide: 'Hide all of these masks',
    show: 'Show all of these masks',
    remove: 'Delete all of these masks',
    duplicate: 'Duplicate this group'
  },
  svg: {
    button: 'Import SVG…',
    exportButton: 'Export SVG…',
    exportHint: 'Save these masks as a drawing the size of your photo, for this app or a drawing program',
    title: 'Import SVG',
    intro: 'Makes a mask from every outline in the file. It has to be drawn over this photo.',
    chooseFile: 'Choose SVG file…',
    orDrop: 'or drop it here',
    askTitle: 'No SVG yet? Let an AI draw one',
    askIntro:
      'For many objects at once, such as the books on a shelf. Use any AI that can look at pictures. Your photo goes only where you paste it.',
    givePhoto: 'Give the AI your photo',
    ruler: 'It has a ruler of pixel numbers on it, which helps the AI to aim.',
    copyPhoto: 'Copy photo',
    savePhoto: 'Save photo…',
    giveRequest: 'Tell it what to outline',
    what: 'What to outline',
    whatExample: 'every book',
    everything: 'every separate object',
    copyRequest: 'Copy request',
    copied: 'Copied ✓',
    bringBack: 'Bring back its answer',
    answer: 'Paste the answer here',
    make: (n: number): string => (n === 1 ? 'Make 1 mask' : `Make ${n} masks`),
    makeNone: 'Make masks',
    noneYet: 'There are no outlines in this text. It has to contain an SVG.',
    close: 'Close',
    drop: 'Drop to make masks from these outlines',
    /** What the AI is asked. */
    request: (width: number, height: number, what: string): string =>
      `The attached photo is ${width} by ${height} pixels. The thin lines and numbers on it are a ruler in photo pixels, not part of the scene.

Outline ${what} in it. Answer with one SVG in a code block and nothing else.

- Start with <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"> and use photo pixels as coordinates.
- Draw one closed <polygon> for each object, or a <path> where its edge is curved. Follow the edge you can see closely, and leave out anything that stands in front of it.
- Go through the photo part by part and look closely where objects are small. Do not skip any.
- Outlines must not overlap.
- Give each one an id that names the object, such as id="Red book".
- Put objects that belong together, such as those on one shelf, in a <g> with an id of its own.
- No background, no text, no embedded picture.`,
    added: (masks: number, groups: number): string =>
      `Made ${masks === 1 ? '1 mask' : `${masks} masks`}${groups ? ` in ${groups === 1 ? '1 group' : `${groups} groups`}` : ''}.`,
    guide: (mask: string): string => `${mask} only lined things up, so it is hidden now.`,
    exported: (masks: number, width: number, height: number): string =>
      `Saved ${masks === 1 ? '1 mask' : `${masks} masks`} as a drawing of ${width} × ${height} pixels.`,
    leftOut: (n: number): string => (n === 1 ? '1 hidden mask was left out.' : `${n} hidden masks were left out.`),
    sizeUnknown:
      'This project was started in an older version, which did not note how large the photo\u2019s file is. In a drawing program, scale the SVG until it covers the photo.',
    stretched: (width: number, height: number): string =>
      `The drawing has other proportions than your photo and was stretched. If the masks are off, ask for an SVG of ${width} by ${height}.`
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
    movesWith: (mask: string): string => `What ${mask} moves with`,
    withAll: 'With everything',
    withMask: (mask: string): string => `With ${mask}`,
    alone: 'On its own',
    various: 'Not all the same',
    targetHint: 'Outlined masks move together. An object at a different depth, like a box in front of the wall, has to be on its own.',
    reset: 'Start alignment over',
    nudge: 'Arrow keys move the selected point by 1 pixel. Hold Shift for 10.',
    noMask: 'Make a mask first, then come back to align it.',
    backToMask: 'Go to Mask',
    next: 'Next: add content'
  },
  content: {
    shows: (mask: string): string => `${mask} shows`,
    noMask: 'Make a mask first, then choose what it shows.',
    choose: 'What should it show?',
    image: 'Image',
    video: 'Video',
    text: 'Text',
    color: 'Color',
    otherEffect: 'Change effect',
    cancel: 'Cancel',
    sample: 'Hello',
    empty: 'A plain color for now. Pick an effect, image, video or text on the right.',
    next: 'Next',
    nextHint: 'Add something that plays after these',
    onTop: 'On top',
    onTopHint: 'Add something that shows at the same time, in front',
    chooseNext: 'What comes next?',
    chooseTop: 'What goes on top?',
    raise: 'Bring this row to the front',
    split: 'Split',
    splitHint: 'Split this mask into parts that each show something else',
    splits: { columns2: 'Two side by side', rows2: 'Two stacked', columns3: 'Three side by side', grid: 'Four' },
    mergeParts: (name: string): string => `Merge back into ${name}`,
    play: 'Play all',
    outlines: 'Outlines',
    outlinesHint: 'Show where the masks are. Only here, not on the projector.',
    dark: 'Dark parts',
    darks: { black: 'Stay black', through: 'See-through' },
    seconds: (n: number): string => `${n} s`,
    mix: 'A different effect on each',
    mixed: 'Mixed effects',
    shuffle: 'Shuffle again',
    oneEffect: 'One effect for all',
    spread: 'How it fills the group',
    spreads: { each: 'In each mask', whole: 'One across all' },
    toAll: (group: string): string => `Goes to every mask in ${group}.`,
    differs: (n: number): string => (n === 1 ? '1 mask shows something of its own.' : `${n} masks show something of their own.`),
    sameForAll: 'Show this on all of them',
    likeGroup: (group: string): string => `This mask shows the same as the rest of ${group}.`,
    changeGroup: (group: string): string => `Change ${group}`,
    ownContent: 'Give it something of its own',
    startFrom: (group: string): string => `Start with what ${group} shows`,
    backToGroup: (group: string): string => `Show the same as ${group}`,
    pickHint: 'Click something in the picture, or in the list under it, to change it.',
    speed: 'Speed',
    intensity: 'Intensity',
    size: 'Size',
    follow: 'Follow the surface',
    relief: 'Relief',
    shade: 'Light and shadow',
    kinds: {
      light: 'Light',
      nature: 'Nature',
      patterns: 'Patterns',
      party: 'Party',
      games: 'Games',
      surface: 'Made from the object\u2019s shape'
    },
    reading: 'Reading the shape of this object…',
    waitingForDepth: 'This follows the shape of the object as soon as the depth reader is downloaded.',
    depthMap: 'Depth: brighter is closer',
    facingMap: 'Which way it faces',
    font: 'Font',
    findFont: 'Find a font',
    noFont: 'No font has that name.',
    style: 'Style',
    spacing: 'Letter spacing',
    side: 'Side',
    sides: { left: 'Left', middle: 'Middle', right: 'Right' },
    scroll: 'Scroll',
    scrolls: { off: 'Off', left: 'Left', right: 'Right', up: 'Up', down: 'Down' },
    tile: 'Tile',
    runX: 'Horizontal speed',
    runY: 'Vertical speed',
    standStill: 'Make it stand still',
    horizontal: 'Horizontal',
    vertical: 'Vertical',
    fit: 'Fit',
    fits: { fill: 'Fill the mask', fit: 'Show all of it' },
    replaceImage: 'Choose another image…',
    replaceVideo: 'Choose another video…',
    videoMissing: 'This video was moved, renamed or deleted. Choose it again.',
    duration: 'Time on screen',
    transition: 'How it appears',
    transitions: { cut: 'Cut', fade: 'Fade', wipe: 'Wipe' },
    remove: (name: string): string => `Remove ${name}`,
    turn: 'Turn',
    turnHandle: 'Drag to turn',
    straighten: 'Make it straight',
    placeHint: 'Drag it in the picture to move it, a corner to resize it, the round handle to turn it.',
    gameHint: 'Drag it in the picture to move it, a corner to resize it, with Shift to stretch it, the round handle to turn it.',
    textHint: 'Drag the text in the picture to move it, the round handle to turn it.',
    recentre: 'Put it back in the middle',
    drop: 'Drop an image, video or effect code to show it here',
    dropNext: 'Play it after the others',
    dropOnTop: 'Show it on top',
    dropInTurn: 'Play them one after another',
    dropTogether: 'Show them side by side'
  },
  shader: {
    mine: 'My effects',
    presets: 'Presets',
    bring: 'Add your own…',
    remove: (name: string): string => `Delete ${name}`,
    deleted: (name: string): string => `${name} was deleted. Projects that show it keep it.`,
    title: 'Make your own effect',
    change: (name: string): string => `Change ${name}`,
    intro: 'Any AI that writes code can do this. Code from Shadertoy, three.js, ISF and plain GLSL works too.',
    ask: 'Tell the AI what you want',
    example: 'slow ink drops spreading in water',
    askChange: 'Tell the AI what to change',
    changeExample: 'make it calmer and add a few sparks',
    paste: 'Bring back its answer',
    code: 'Paste the code here',
    chooseFile: 'Choose a file…',
    nameIt: 'Name it',
    unnamed: 'My effect',
    /** For a slider in the code with the name of one that every effect has. */
    second: (label: string): string => `${label} in the code`,
    add: 'Add effect',
    save: 'Save changes',
    waiting: 'The effect runs here as soon as there is code.',
    checking: 'Trying it out…',
    none: 'There is no shader in this text. It should have a function called effect, mainImage or main.',
    broken: 'This code has a mistake',
    line: (line: number, what: string): string => `Line ${line}: ${what}`,
    copyErrors: 'Copy this for the AI',
    works: 'It works ✓',
    controls: (names: string[]): string => `Besides Speed, Intensity and Size you can change: ${names.join(', ')}.`,
    noControls: 'You can change its Speed, Intensity and Size.',
    noGraphics: 'The graphics card did not answer. Close this window and try again.',
    slow: (rate: number): string => `It is heavy: across a whole projector it runs at about ${rate} pictures a second. On smaller masks it is faster.`,
    tooSlow: 'This is too heavy for this Mac and could freeze the projector. Ask the AI for a lighter version with fewer steps.',
    wantsPicture: 'It was made to work on a picture. It gets random dots instead, so it may look different.',
    hasPasses: 'It draws in several passes. Only the first one works here, so it may look different.',
    colors: 'Colors',
    whoseColors: { own: 'Its own', mine: 'One I pick' },
    switches: { off: 'Off', on: 'On' },
    reset: 'Put its sliders back',
    edit: 'Change its code…',
    keep: 'Keep in My effects',
    /** What the AI is asked. */
    request: (wish: string, code: string | null): string =>
      `${code ? 'Change the effect below for a projection mapping app' : 'Write an effect for a projection mapping app'}: ${wish}

Answer with one code block and nothing else. It is GLSL ES 3.00 (WebGL 2), in exactly this form:

// name: Short name
// color: #35c8ff
uniform float swirl;        // 0 to 3, default 1
uniform vec3 secondColor;   // color, default #ffcc66

vec3 effect(vec2 uv, vec2 p, float t, float edge) {
  // ...
  return color;
}

What it gets:
- p: the position to draw with. The middle is 0,0, y goes up, and the height runs from -0.5 to 0.5.
- uv: 0 to 1 across the shape, y goes down.
- t: time in seconds. It never stops, so keep the movement endless.
- edge: how far the edge of the shape is, as a share of its height. 0 is on the edge.
- uColor: a vec3 with the color the person picks. Use it as the main color. "// color:" is what it starts with.
- normal and depth: which way the real object faces here (x right, y up, z towards the viewer) and how near it is, 0 to 1. Only use these if the effect should follow the shape of the object.
- These functions exist already: float hash(vec2), float noise(vec2), float fbm(vec2), and vec3 shiftHue(vec3 color, float turn), where 1.0 is a full turn.

Rules:
- A projector cannot make black: black means no light. Keep the background truly black and let bright shapes stand out, unless something else is asked for.
- The app already has sliders for speed, brightness and size. Add 2 to 5 of your own as uniforms, each with its range and default in a comment as above.
- Helper functions go above effect. No main, no textures, no other inputs, no #version line.
- It must run at 60 pictures a second at 1920 by 1080. Loops need a fixed end, with fewer than 80 steps in all.
- Write numbers with a decimal point: 1.0, not 1.${code ? `

The effect as it is now:

\`\`\`glsl
${code.trim()}
\`\`\`` : ''}`,
    /** What the AI is told when its code does not run. */
    repair: (errors: string): string =>
      `The app could not run your code. The graphics driver says:

${errors}

Fix this, look for other mistakes of the same kind, and answer with the complete code in one block. Keep to the form and rules from before.`
  },
  effects: {
    waves: 'Waves',
    flow: 'Color flow',
    smoke: 'Smoke',
    fire: 'Fire',
    water: 'Water',
    lightning: 'Lightning',
    grid: 'Grid',
    stars: 'Stars',
    kaleidoscope: 'Kaleidoscope',
    sweep: 'Light sweep',
    edge: 'Glowing edge',
    pulse: 'Pulse',
    contours: 'Contours',
    scan: 'Depth scan',
    liquid: 'Liquid',
    chrome: 'Chrome',
    light: 'Moving light',
    rainbow: 'Rainbow',
    fireworks: 'Fireworks',
    aurora: 'Aurora',
    lava: 'Lava lamp',
    dots: 'Dots',
    spiral: 'Spiral',
    tunnel: 'Tunnel',
    code: 'Falling code',
    lasers: 'Lasers',
    sequins: 'Sequins',
    blocks: 'Falling blocks',
    maze: 'Maze chase',
    invaders: 'Alien rows',
    snake: 'Snake',
    breaker: 'Brick breaker'
  },
  grid: {
    open: 'Grid…',
    cut: 'Cut it into a grid…',
    title: (mask: string): string => `Cut ${mask} into a grid`,
    intro: 'Every cell becomes a mask, all of them in one group. The grid follows the perspective of the surface.',
    columns: 'Columns',
    rows: 'Rows',
    gap: 'Gap',
    order: 'Rows are',
    orders: { straight: 'Straight', bricks: 'Shifted, like bricks' },
    make: (n: number): string => (n === 1 ? 'Make 1 mask' : `Make ${n} masks`),
    tooMany: (n: number, most: number): string => `That would be ${n} masks. Up to ${most} are possible.`,
    group: (mask: string): string => `${mask} grid`
  },
  output: {
    start: 'Start projecting',
    startOn: (name: string): string => `Project on ${name}`,
    preview: 'Open preview window',
    stop: 'Stop projecting',
    none: 'No projector found. Connect it, and set your Mac to extend the display instead of mirroring.',
    align: 'Align mode',
    show: 'Show mode',
    toggle: 'Space'
  },
  music: {
    button: 'Music',
    hint: 'Listen to the music that is playing',
    title: 'Listen to music',
    off: 'Play music in any app, then start listening. The bars show what is heard.',
    starting: 'Waiting for macOS. It may ask for your permission.',
    waiting: 'Listening…',
    music: 'Hearing the music \u2713',
    nothing: {
      mac: 'Nothing to hear yet. Play some music on this Mac. If it stays like this, check the permission.',
      microphone: 'Nothing to hear yet. Turn the music up, or bring the Mac closer.'
    },
    source: 'Listen to',
    sources: { mac: 'This Mac', microphone: 'Microphone' },
    ranges: { bass: 'Bass', mid: 'Mid', treble: 'Treble' },
    start: 'Start listening',
    stop: 'Stop listening',
    again: 'Try again',
    denied: {
      mac: 'macOS does not let this app hear what the Mac plays. Turn it on in System Settings, under System Audio Recording Only, then try again.',
      microphone: 'macOS does not let this app use the microphone. Turn it on in System Settings, then try again.'
    },
    missing: 'There is no microphone. Connect one, then try again.',
    failed: 'The sound could not be opened. Try again, or listen to the other source.',
    settings: 'Open System Settings',
    tooOld: 'Hearing this Mac needs macOS 14.2 or newer, so it listens to the microphone.',
    sensitivity: 'Sensitivity',
    fade: 'Fade slowly',
    delay: 'Delay',
    delayHint: 'With Bluetooth speakers the light can be early. Raise the delay until it matches.',
    privacy: 'It only measures how loud the music is. Nothing is recorded, played back or sent anywhere.'
  },
  react: {
    title: 'React to music',
    modes: { off: 'Off', together: 'Together', equalizer: 'Equalizer' },
    reacts: 'Reacts to music',
    some: 'Some of its masks react by themselves. Pick one to make them all do the same.',
    part: 'Light up with',
    all: 'All',
    rest: 'Light when quiet',
    direction: 'Direction',
    directions: { up: 'Up', down: 'Down', right: 'Right', left: 'Left', center: 'From middle', each: 'One by one' },
    explained: {
      up: 'Every column is a tone. Louder fills it higher.',
      down: 'Every column is a tone. Louder fills it further down.',
      right: 'Every row is a tone. Louder fills it further to the right.',
      left: 'Every row is a tone. Louder fills it further to the left.',
      center: 'Opens from the middle with how loud the music is.',
      each: 'Every mask is a tone and gets brighter with it.'
    },
    bands: 'Bands',
    bass: 'Bass side',
    sides: { plain: 'Left', flipped: 'Right' },
    ends: { plain: 'Bottom', flipped: 'Top' },
    exceptions: { group: 'Like group', own: 'Own band', off: 'Not at all' },
    likeGroup: (group: string, mode: string): string => `${group} is set to ${mode}.`,
    band: 'Band',
    bandHint: '1 is the deepest bass.',
    oneMask: (n: number): string => `An equalizer needs a group of masks. This is one mask with ${n} shapes.`,
    splitShapes: (n: number): string => `Make ${n} masks and an equalizer`,
    needsGroup: 'An equalizer needs a group of masks.',
    needsSplit: 'An equalizer needs several masks. Draw more, or cut this one.',
    deaf: 'Nothing is listening, so all light stays on.',
    silent: 'There is no music to hear, so the light stays low.',
    openMusic: 'Open Music'
  },
  errors: {
    photo: 'That file could not be opened as a photo. Try a JPG, PNG or HEIC.',
    image: 'That file could not be opened. Try a JPG, PNG or HEIC image, or an MP4 or MOV video.',
    video: 'That video could not be played. Try an MP4 or MOV made with H.264.',
    project: 'That file is not a project this version can open.',
    save: 'The file could not be saved. Try another folder.',
    effects: 'Your effects could not be saved on this Mac.',
    nothingToExport: 'There is no mask to export. Draw one, or show a hidden one.',
    svg: 'There are no outlines in that SVG. It needs shapes, such as a path, polygon or rectangle.',
    copy: 'That could not be copied. Click the window and try again.',
    segment: 'The smart selector stopped working. Use Brush or Shape, or restart the app.',
    depth: 'The shape of this object could not be read. Restart the app to try again.'
  },
  about: {
    button: 'About this app',
    version: (v: string): string => `Version ${v}`,
    by: (name: string): string => `Made by ${name}`,
    source: 'Source code and guide',
    close: 'Close',
    check: 'Check for updates',
    asksOnly: 'Asks GitHub for the latest version. The app never does this by itself.',
    checking: 'Looking for a new version…',
    none: 'There is no published version yet.',
    current: 'This is the latest version.',
    available: (v: string): string => `Version ${v} is available.`,
    download: 'Download it',
    seePage: 'See it on GitHub',
    downloading: (done: number, total: number): string => `Downloading: ${done} of ${total} MB`,
    opened: (v: string): string =>
      `Version ${v} is open in Finder. Quit this app, drag the new one to Applications and choose Replace. Your projects and effects stay.`,
    failed: {
      checking: 'GitHub could not be reached. Check your internet connection and try again.',
      downloading: 'The new version could not be downloaded. Check for updates to try again.'
    }
  },
  undo: 'Undo',
  redo: 'Redo',
  save: 'Save',
  dismiss: 'Dismiss'
}

export const t = en
