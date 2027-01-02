// Drawn over the board: the way home, and arrows at what to tap. It never
// takes a tap itself.
import { VIEWBOX } from '../board/BoardArt';
import { cellPoint, progressPose, type Pt } from '../board/geometry';
import { HOME } from './referee';
import { YOU } from './steps';

const at = (progress: number): Pt => progressPose(YOU, 0, progress, YOU);

// It starts one cell ahead, so that it does not run over the token that waits.
const ROUTE = Array.from({ length: HOME - 1 }, (_, p) => at(p + 1))
  .map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('') + 'V8.9';

const LOW = 12.5; // board units, of 15
const ARROW = 'M0 1.2L.48 1.76H.2V2.3H-.2V1.76H-.48Z';

const Route = () => (
  <g fill="none" strokeLinecap="round" strokeLinejoin="round" className="tut-route">
    <path d={ROUTE} pathLength={1} stroke="var(--surface)" strokeWidth=".64" />
    <path d={ROUTE} pathLength={1} stroke="var(--seat-0)" strokeWidth=".34" />
    <path className="tut-route-end" d="M6.8 9.35L7.5 8.5L8.2 9.35" stroke="var(--seat-0)" strokeWidth=".34" />
  </g>
);

export interface BoardTarget extends Pt { key: string }

export const tokenTarget = (token: number, progress: number): BoardTarget =>
  ({ ...progressPose(YOU, token, progress, YOU), key: `t${token}` });
export const cellTarget = (cell: number): BoardTarget => ({ ...cellPoint(cell, YOU), key: `c${cell}` });

interface GuideProps { route: boolean; mark: number | null; targets: BoardTarget[] }

export const BoardGuide = ({ route, mark, targets }: GuideProps) => (
  <svg className="tut-guide" viewBox={VIEWBOX} aria-hidden="true">
    {route && <Route />}
    {mark !== null && (
      <g fill="none" transform={`translate(${cellPoint(mark, YOU).x} ${cellPoint(mark, YOU).y})`} className="tut-mark">
        <circle r=".84" stroke="var(--surface)" strokeWidth=".32" />
        <circle r=".84" stroke="var(--text)" strokeWidth=".14" />
      </g>
    )}
    {targets.map((t) => (
      <g key={t.key} transform={`translate(${t.x} ${t.y})`}>
        <circle className="tut-ring" r=".8" fill="none" stroke="var(--surface)" strokeWidth=".32" />
        <circle className="tut-ring" r=".8" fill="none" stroke="var(--link)" strokeWidth=".18" />
        {/* The way ahead always leads up or left, so the arrow comes from below.
            On the bottom rows there is no room below, and it comes from the left. */}
        <g transform={t.y > LOW ? 'rotate(90)' : undefined}>
          <g className="tut-arrow" strokeLinejoin="round"><path d={ARROW} strokeWidth=".62" stroke="var(--surface)" /><path d={ARROW} strokeWidth=".28" stroke="var(--link)" fill="var(--link)" /></g>
        </g>
      </g>
    ))}
  </svg>
);
