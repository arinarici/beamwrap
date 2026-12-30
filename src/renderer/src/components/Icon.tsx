const PATHS = {
  add: 'M12 5v14M5 12h14',
  remove: 'M5 12h14',
  brush: 'M20 4 10 14M10 14c-3-1-5 1-5 3 0 1-1 2-2 2 2 2 9 2 9-3 0-1-1-2-2-2Z',
  erase: 'M8 20h12M5 14l8-9 6 5-8 10H8l-4-4 1-2ZM9 9l6 6',
  shape: 'M5 7 16 4l4 12-13 4L5 7Z',
  pen: 'm4 20 2-8 7-6 5 5-6 7-8 2Zm0 0 7-7M14 5l2-2 5 5-2 2',
  rectangle: 'M4 6h16v12H4V6Z',
  circle: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z',
  undo: 'M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3',
  redo: 'm16 5 4 4-4 4M20 9H10a5 5 0 0 0 0 10h3',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  eyeOff: 'M4 4l16 16M9 6c1-.6 2-1 3-1 6 0 10 7 10 7s-1 2-3 4M6 8c-2.500 2-4 4-4 4s4 7 10 7c1 0 2-.2 3-.6',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  video: 'M3 6h12v12H3V6Zm12 5 6-4v10l-6-4',
  text: 'M5 7V5h14v2M12 5v14M9 19h6',
  drop: 'M12 3s7 7.500 7 12a7 7 0 0 1-14 0c0-4.500 7-12 7-12Z',
  play: 'M7 4.500 19 12 7 19.500v-15Z',
  copy: 'M9 9h11v11H9V9Zm-5 6V4h11',
  close: 'm7 7 10 10M17 7 7 17',
  layers: 'm12 4 9 5-9 5-9-5 9-5ZM4 14l8 4.500 8-4.500',
  raise: 'M12 19V6M6 12l6-6 6 6',
  cut: 'M12 4v16',
  fade: 'M4 19 20 5v14H4Z',
  wipe: 'M4 5h16v14H4V5Zm8 0v14M15 12h3M16.500 10.500 18 12l-1.500 1.500',
  split: 'M4 5h16v14H4V5Zm8 0v14M4 12h16',
  cells: 'M4 4h16v16H4V4Zm5.300 0v16M14.700 4v16M4 9.300h16M4 14.700h16',
  merge: 'M5 5v3c0 4 7 3 7 8v3M19 5v3c0 4-7 3-7 8',
  together: 'M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z',
  alone: 'M7 7h10v10H7V7Z',
  link: 'm9 15 6-6M11 6.500l2-2a4 4 0 0 1 6 6l-2 2M13 17.500l-2 2a4 4 0 0 1-6-6l2-2',
  more: 'm7 10 5 5 5-5',
  columns2: 'M4 5h16v14H4V5Zm8 0v14',
  columns3: 'M3 5h18v14H3V5Zm6 0v14M15 5v14',
  rows2: 'M4 5h16v14H4V5Zm0 7h16',
  fold: 'm9 6 6 6-6 6',
  code: 'm8 7-5 5 5 5m8-10 5 5-5 5M14 4l-4 16',
  group: 'M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z',
  shuffle: 'M3 7h4l10 10h4m-3-3 3 3-3 3M3 17h4l3-3m4-4 3-3h4m-3-3 3 3-3 3',
  music: 'M9 18V6l11-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  import: 'M12 4v11m-5-5 5 5 5-5M4 20h16',
  export: 'M12 15V4m-5 5 5-5 5 5M4 20h16',
  photo: 'M4 5h16v14H4V5Zm0 11 5-5 4 4 3-3 4 4M15 9h.01'
}

export type IconName = keyof typeof PATHS

export function Icon({ name }: { name: IconName }): React.JSX.Element {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
