import type { Pt } from '../../../shared/geometry'
import { t } from '../strings'

/** The round handle that turns what it belongs to. `scale` is the size of a screen pixel in the drawing. */
export function TurnHandle({ at, scale = 1 }: { at: Pt; scale?: number }): React.JSX.Element {
  return (
    <g data-turn className="picture-turn" transform={`translate(${at.x} ${at.y}) scale(${scale})`}>
      <title>{t.content.turnHandle}</title>
      <circle r="13" />
      <path d="M5.500 0a5.500 5.500 0 1 1-1.800-4.100M4.200-7.500v3.700H.5" />
    </g>
  )
}
