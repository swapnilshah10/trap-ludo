// Drawn over the board: the way home, and arrows at what to tap. It never
// takes a tap itself.
import { VIEWBOX } from '../board/BoardArt';
import { cellPoint, progressPose, type Pt } from '../board/geometry';
import arrow from './pointer.svg';
import { HOME } from './referee';
import { YOU } from './steps';

const at = (progress: number): Pt => progressPose(YOU, 0, progress, YOU);

const ROUTE = Array.from({ length: HOME }, (_, p) => at(p))
  .map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('') + 'V8.9';

const Route = () => (
  <g fill="none" strokeLinecap="round" strokeLinejoin="round" className="tut-route">
    <path d={ROUTE} pathLength={1} stroke="var(--ink)" strokeWidth=".56" />
    <path d={ROUTE} pathLength={1} stroke="var(--seat-2)" strokeWidth=".3" />
    <path className="tut-route-end" d="M6.75 9.3L7.5 8.35L8.25 9.3Z" fill="var(--seat-2)" stroke="var(--ink)" strokeWidth=".18" />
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
        <circle r="1" stroke="var(--ink)" strokeWidth=".34" />
        <circle r="1" stroke="var(--paper)" strokeWidth=".18" />
      </g>
    )}
    {targets.map((t) => (
      <g key={t.key} transform={`translate(${t.x} ${t.y})`}>
        <circle className="tut-ring" r=".92" fill="none" stroke="var(--ink)" strokeWidth=".3" />
        <circle className="tut-ring" r=".92" fill="none" stroke="var(--seat-2)" strokeWidth=".15" />
        {/* The way ahead always leads up or left, so the arrow comes from below. */}
        <g className="tut-arrow"><image href={arrow} x="-.8" y=".85" width="1.6" height="1.84" /></g>
      </g>
    ))}
  </svg>
);
