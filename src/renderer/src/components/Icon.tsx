const PATHS = {
  add: 'M12 5v14M5 12h14',
  remove: 'M5 12h14',
  brush: 'M20 4 10 14M10 14c-3-1-5 1-5 3 0 1-1 2-2 2 2 2 9 2 9-3 0-1-1-2-2-2Z',
  erase: 'M8 20h12M5 14l8-9 6 5-8 10H8l-4-4 1-2ZM9 9l6 6',
  shape: 'M5 7 16 4l4 12-13 4L5 7Z',
  undo: 'M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3',
  redo: 'm16 5 4 4-4 4M20 9H10a5 5 0 0 0 0 10h3',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  eyeOff: 'M4 4l16 16M9 6c1-.6 2-1 3-1 6 0 10 7 10 7s-1 2-3 4M6 8c-2.500 2-4 4-4 4s4 7 10 7c1 0 2-.2 3-.6',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  video: 'M3 6h12v12H3V6Zm12 5 6-4v10l-6-4',
  text: 'M5 7V5h14v2M12 5v14M9 19h6',
  drop: 'M12 3s7 7.500 7 12a7 7 0 0 1-14 0c0-4.500 7-12 7-12Z',
  play: 'M7 4.500 19 12 7 19.500v-15Z',
  earlier: 'm14 6-6 6 6 6',
  later: 'm10 6 6 6-6 6',
  photo: 'M4 5h16v14H4V5Zm0 11 5-5 4 4 3-3 4 4M15 9h.01'
}

export function Icon({ name }: { name: keyof typeof PATHS }): React.JSX.Element {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
