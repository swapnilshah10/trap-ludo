import { type FC, type KeyboardEvent, type MouseEvent, type PointerEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { t } from '../i18n';
import type { Seat } from '../net/protocol';
import '../styles/tokens.css';
import './colours.css';
import './board.css';
import { BoardArt, VIEWBOX } from './BoardArt';
import type { BoardProps } from './contract';
import { castName, seatColour } from './Emblem';
import {
  GRID, HOME, HOME_COLUMN, PLATE, type Pose, type Pt, YARD, cellPoint, destination, nearest, offsetOf,
  platePoint, progressPose, sideOf, tokenKey, tokenPoses,
} from './geometry';
import { type LinkRef, Links, linkId, linksOf } from './LinkArt';
import { linkPath } from './links';
import { type Marker, Markers, TokenArt } from './Pieces';
import type { Cue } from './plan';
import { FrozenSign, Scene } from './Scene';
import { playSound } from './sound';
import { useBatch } from './useBatch';

const SEATS: Seat[] = [0, 1, 2, 3];
const LIT_MS = 2000; // how long a tapped snake or ladder stays picked out
const TOUCH_PX = 32; // reach of a tap around a target: covers a 44 px square

const place = (p: Pose, extra = '') =>
  `translate(${((p.x - 0.5) * 100).toFixed(2)}%, ${((p.y - 0.5) * 100).toFixed(2)}%) scale(${p.s.toFixed(3)})${extra}`;

const spot = (cell: number) => t('{animal} side, step {step}', { animal: castName(sideOf(cell)), step: offsetOf(cell) + 1 });

/** Names a position for screen readers. */
function where(seat: Seat, progress: number): string {
  if (progress <= YARD) return t('the yard');
  if (progress >= HOME) return t('home');
  if (progress >= HOME_COLUMN) return t('home column step {step} of 5', { step: progress - HOME_COLUMN + 1 });
  return spot((13 * seat + progress) % 52);
}

/** Frames of a thrown token: a curve from a to b with a spin. */
function throwFrames(a: Pose, b: Pose, lift: number, spin: number): Keyframe[] {
  const N = 10;
  return Array.from({ length: N + 1 }, (_, i) => {
    const t = i / N;
    const up = 4 * t * (1 - t);
    return {
      transform: place({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t - up * lift,
        s: a.s + (b.s - a.s) * t + up * 0.7,
      }, ` rotate(${(spin * t).toFixed(0)}deg)`),
    };
  });
}

/** Frames of a token that changes places: a wide bow, so that two of them pass each other. */
function bowFrames(a: Pose, b: Pose): Keyframe[] {
  const N = 10;
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const wide = Math.min(1.8, len * 0.3);
  return Array.from({ length: N + 1 }, (_, i) => {
    const t = i / N;
    const up = 4 * t * (1 - t);
    return {
      transform: place({
        x: a.x + (b.x - a.x) * t - ((b.y - a.y) / len) * wide * up,
        y: a.y + (b.y - a.y) * t + ((b.x - a.x) / len) * wide * up,
        s: a.s + (b.s - a.s) * t + up * 0.6,
      }, ` rotate(${(360 * t).toFixed(0)}deg)`),
    };
  });
}

/** Reads the label of a move as one sentence. */
function moveLabel(token: number, from: string, to: string, slide: 'snake' | 'ladder' | null): string {
  const values = { token, from, to };
  if (slide === 'ladder') return t('Move token {token} from {from} to {to}, up a ladder', values);
  if (slide === 'snake') return t('Move token {token} from {from} to {to}, down a snake', values);
  return t('Move token {token} from {from} to {to}', values);
}

function spotLabel(cell: number, chosen: boolean, real: boolean): string {
  const place = spot(cell);
  if (!chosen) return place;
  return real ? t('{place}, real trap', { place }) : t('{place}, fake trap', { place });
}

const TRAP_SOUND = { home: 'laugh', freeze: 'ice', swap: 'swap', steal: 'steal' } as const;

const activeOf = (cue: Cue | null) =>
  cue && (cue.kind === 'hop' || cue.kind === 'slide' || cue.kind === 'trap' || cue.kind === 'bluff')
    ? tokenKey(cue.seat, cue.token) : null;

export const Board: FC<BoardProps> = ({ view, batch, onBatchDone, me, names, moving, placing }) => {
  const inner = useRef<HTMLDivElement>(null);
  const tokenEls = useRef(new Map<string, HTMLElement>());
  const running = useRef<Animation[]>([]);
  const [aim, setAim] = useState<number | null>(null);
  const [focus, setFocus] = useState<number | null>(null);
  const [tapped, setTapped] = useState<{ link: LinkRef } | null>(null);

  const cancelAll = () => {
    for (const a of running.current) a.cancel();
    running.current = [];
  };

  // Decoration for one step. The step's state is already on the page.
  const animate = useCallback((cue: Cue, ms: number, reduced: boolean) => {
    cancelAll();
    if (cue.kind === 'roll') playSound('roll');
    if (cue.kind === 'plant') playSound('plant');
    if (cue.kind === 'hop') playSound('step');
    if (cue.kind === 'slide') playSound(cue.slide);
    if (cue.kind === 'bluff' && !cue.quick) playSound('bluff');
    if (cue.kind === 'trap' && cue.phase === 'open') playSound('snap');
    if (cue.kind === 'trap' && cue.phase === 'laugh') playSound(TRAP_SOUND[cue.type]);
    if (cue.kind === 'swap') playSound('pass');
    if (cue.kind === 'loot') playSound('loot');
    if (cue.kind === 'skip') playSound('skip');
    if (cue.kind === 'time') playSound('time');
    if (cue.kind === 'capture') playSound('capture');
    if (cue.kind === 'home') playSound('home');
    if (cue.kind === 'win') playSound('win');
    if (reduced || !('seat' in cue) || !('token' in cue)) return;

    const el = tokenEls.current.get(tokenKey(cue.seat, cue.token));
    if (!el || typeof el.animate !== 'function') return;
    const go = (frames: Keyframe[], easing = 'linear') =>
      running.current.push(el.animate(frames, { duration: ms, easing, fill: 'both' }));
    const at = (progress: number) => progressPose(cue.seat, cue.token, progress, me);
    const pit = (cell: number): Pose => ({ ...cellPoint(cell, me), s: 1 });

    switch (cue.kind) {
      case 'hop': {
        const a = at(cue.from);
        const b = at(cue.to);
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 0.34, s: 1.16 };
        go([{ transform: place(a) }, { transform: place(mid), easing: 'ease-in', offset: 0.5 }, { transform: place(b, ' scale(1.14, .84)'), offset: 0.86 }, { transform: place(b) }]);
        break;
      }
      case 'slide': {
        const seatCell = (13 * cue.seat + cue.from) % 52;
        const path = linkPath(seatCell, (13 * cue.seat + cue.to) % 52, cue.slide, me);
        const stride = Math.max(1, Math.floor(path.length / 24));
        const pts = path.filter((_, i) => i % stride === 0 || i === path.length - 1);
        go(pts.map((p, i) => ({
          transform: place({ ...p, s: i === pts.length - 1 ? 1 : 0.92 },
            cue.slide === 'snake' ? ` rotate(${i % 4 < 2 ? 8 : -8}deg)` : ` translateY(${i % 3 === 1 ? -8 : 0}%)`),
        })), cue.slide === 'snake' ? 'cubic-bezier(.45,.05,.6,1)' : 'linear');
        break;
      }
      case 'bluff': {
        const p = pit(cue.cell);
        go(cue.quick
          ? [{ transform: place(p) }, { transform: place({ ...p, s: 1.12 }) }, { transform: place(p) }]
          : [0, -7, 7, -5, 5, 0, 0].map((x, i) => ({
            transform: place({ ...p, x: p.x + x / 100, y: p.y - (i === 5 ? 0.3 : 0), s: i === 5 ? 1.15 : 1 }),
          })));
        break;
      }
      case 'trap': {
        const p = pit(cue.cell);
        if (cue.phase === 'open') {
          go([
            { transform: place(p) },
            { transform: place({ ...p, y: p.y - 0.5, s: 1.3 }), offset: 0.35 },
            { transform: place({ ...p, s: 0.05 }, ' rotate(200deg)') },
          ], 'ease-in');
        } else if (cue.phase === 'fly' && cue.type !== 'home') {
          go([{ transform: place({ ...p, s: 0.05 }) }, { transform: place({ ...p, s: 1.2 }), offset: 0.7 }, { transform: place(p) }], 'ease-out');
        } else if (cue.phase === 'fly') {
          go(throwFrames({ ...p, s: 0.3 }, at(YARD), 2.2, 720), 'cubic-bezier(.3,.1,.5,1)');
        }
        break;
      }
      case 'swap': {
        go(bowFrames(at(cue.from), at(cue.to)), 'cubic-bezier(.4,.1,.5,1)');
        const other = tokenEls.current.get(tokenKey(cue.owner, cue.ownerToken));
        const pose = (progress: number) => progressPose(cue.owner, cue.ownerToken, progress, me);
        if (other) running.current.push(other.animate(bowFrames(pose(cue.ownerFrom), pose(cue.ownerTo)), { duration: ms, easing: 'cubic-bezier(.4,.1,.5,1)', fill: 'both' }));
        break;
      }
      case 'capture':
        go(throwFrames(pit(cue.cell), at(YARD), 1.8, 540), 'cubic-bezier(.2,.4,.5,1)');
        break;
      case 'home': {
        const b = at(HOME);
        go([{ transform: place({ ...b, s: 1 }) }, { transform: place({ ...b, y: b.y - 0.6, s: 1.7 }, ' rotate(180deg)') }, { transform: place(b, ' rotate(360deg)') }], 'ease-in-out');
        break;
      }
    }
  }, [me]);

  const { shown, cue, busy, skipScene } = useBatch(view, batch, onBatchDone, animate);

  useLayoutEffect(() => {
    if (!cue) cancelAll();
  }, [cue]);
  useEffect(() => cancelAll, []);

  // A tap anywhere, or Escape, skips the trap scene.
  const inTrap = cue?.kind === 'trap';
  useEffect(() => {
    if (!inTrap) return;
    const onClick = () => { skipScene(); };
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') skipScene(); };
    window.addEventListener('click', onClick);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', onClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [inTrap, skipScene]);

  const current = batch ? batch.view : view;
  const layout = current.layout;
  const layoutKey = JSON.stringify([layout.ladders, layout.snakes, layout.safe]);
  const seatsKey = Object.keys(shown.tokens).join(',');
  const nameKey = SEATS.map((s) => (names[s] ?? '').replace(/\n/g, ' ')).join('\n');

  // A tapped slide stays picked out for a moment. Play always takes over.
  useEffect(() => {
    if (!tapped) return;
    const t = setTimeout(() => setTapped(null), LIT_MS);
    return () => clearTimeout(t);
  }, [tapped]);
  useEffect(() => { if (busy) setTapped(null); }, [busy]);

  const active = activeOf(cue);
  const poses = useMemo(() => tokenPoses(shown.tokens, me, active), [shown.tokens, me, active]);

  // Movable tokens for the selected die.
  const targets = useMemo(() => {
    const die = moving?.die ?? null;
    if (busy || !moving || die === null || !view.dice) return [];
    const seat = view.turn;
    const pips = view.dice[die];
    return view.legal.filter((m) => m.die === die).map((move) => {
      const progress = shown.tokens[seat]?.[move.token] ?? YARD;
      const pose = poses.get(tokenKey(seat, move.token)) ?? progressPose(seat, move.token, progress, me);
      return { x: pose.x, y: pose.y, move, seat, progress, pose, dest: destination(seat, progress, pips, view.layout) };
    });
  }, [busy, moving, view, shown.tokens, poses, me]);

  const spots = useMemo(
    () => (placing && !busy ? layout.placeable.map((cell) => ({ ...cellPoint(cell, me), cell })) : []),
    [placing !== null, busy, layoutKey, me],
  );

  // `real` may be a cell or an index into `cells`. Cells below 3 are never placeable.
  const realCell = placing && placing.real !== null
    ? (placing.cells.includes(placing.real) ? placing.real : placing.cells[placing.real] ?? null) : null;

  const placingKey = placing ? `${placing.seat}:${placing.cells.join()}:${realCell}:${placing.trap}` : '';
  const { teams } = current.options;
  const badges = teams || current.options.traps === 'mixed';
  const markers = useMemo<Marker[]>(() => {
    const placed = shown.markers.map((m) => ({ key: String(m.id), owner: m.owner, cell: m.cell, real: m.real, kind: m.kind }));
    if (!placing) return placed;
    const mine = placing.cells.map((cell) => ({ key: `p${cell}`, owner: placing.seat, cell, real: cell === realCell, kind: placing.trap }));
    // A partner's flags are no secret, so the team can plan together.
    return teams ? [...mine, ...placed.filter((m) => m.owner !== placing.seat)] : mine;
  }, [placingKey, shown.markers, teams]);

  // Slides that a move with the selected die would use.
  const onOffer: LinkRef[] = targets.filter((t) => t.dest.slide !== null).map((t) => ({
    kind: t.dest.slide!, from: (13 * t.seat + t.dest.land) % 52, to: (13 * t.seat + t.dest.final) % 52,
  }));
  const picked = tapped && !busy && targets.length === 0 ? tapped.link : null;
  const lit = onOffer.length > 0 ? onOffer : picked ? [picked] : [];
  const strength = lit.length > 0 || targets.length > 0 ? 'quiet' : !busy && (moving || placing) ? 'calm' : 'full';

  /** The slide under a tap, unless a token or a marker cell lies there. */
  const linkAt = (p: Pt): LinkRef | null => {
    const near = (q: Pt, r: number) => Math.hypot(q.x - p.x, q.y - p.y) < r;
    if ([...poses.values()].some((q) => near(q, 0.6))) return null;
    if (markers.some((m) => near(cellPoint(m.cell, me), 0.6))) return null;
    let best: LinkRef | null = null;
    let reach = 0.75;
    for (const l of linksOf(layout)) {
      for (const q of linkPath(l.from, l.to, l.kind, me)) {
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d < reach) { best = l; reach = d; }
      }
    }
    return best;
  };

  // Taps: the nearest target wins, wherever the finger lands around it.
  const locate = (e: { clientX: number; clientY: number }): { p: Pt; reach: number } | null => {
    const box = inner.current?.getBoundingClientRect();
    if (!box || box.width === 0) return null;
    const cell = box.width / GRID;
    return {
      p: { x: (e.clientX - box.left) / cell, y: (e.clientY - box.top) / cell },
      reach: Math.max(1.1, TOUCH_PX / cell),
    };
  };
  const act = (key: string) => {
    if (placing) placing.onTapCell(Number(key));
    else {
      const target = targets.find((t) => String(t.move.token) === key);
      if (target) moving?.onMove(target.move);
    }
  };
  const onClick = (e: MouseEvent) => {
    setAim(null);
    if (busy) return;
    const button = (e.target as Element).closest<HTMLElement>('[data-key]');
    const hit = e.detail === 0 ? null : locate(e); // detail 0: keyboard or assistive tech
    if (!hit) {
      if (button) act(button.dataset.key!);
      return;
    }
    const spotHit = placing ? nearest(hit.p, spots, hit.reach) : null;
    const tokenHit = placing ? null : nearest(hit.p, targets, hit.reach);
    if (spotHit) act(String(spotHit.cell));
    else if (tokenHit) act(String(tokenHit.move.token));
    else if (targets.length === 0) {
      const link = linkAt(hit.p);
      setTapped(link && { link });
    }
  };
  const onAim = (e: PointerEvent) => {
    if (spots.length === 0) return;
    const hit = locate(e);
    const cell = hit && nearest(hit.p, spots, hit.reach)?.cell;
    setAim(cell ?? null);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    // Arrow keys jump to the nearest target in that direction.
    const dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    const from = (e.target as HTMLElement).dataset?.key;
    if (!dir || from === undefined) return;
    const list = placing
      ? spots.map((s) => ({ key: String(s.cell), x: s.x, y: s.y }))
      : targets.map((t) => ({ key: String(t.move.token), x: t.x, y: t.y }));
    const here = list.find((t) => t.key === from);
    if (!here) return;
    e.preventDefault();
    let best: string | null = null;
    let score = Infinity;
    for (const t of list) {
      const along = (t.x - here.x) * dir[0] + (t.y - here.y) * dir[1];
      const across = Math.abs((t.x - here.x) * dir[1]) + Math.abs((t.y - here.y) * dir[0]);
      if (along > 0.1 && along + across * 2 < score) { best = t.key; score = along + across * 2; }
    }
    if (best !== null) inner.current?.querySelector<HTMLElement>(`[data-key="${best}"]`)?.focus();
  };

  const turnSeat = current.phase === 'rolling' || current.phase === 'moving' ? (cue && 'token' in cue && cue.kind !== 'capture' ? cue.seat : shown.turn) : null;
  const plate = turnSeat === null ? null : platePoint(turnSeat, me);
  const movable = new Set(targets.map((t) => tokenKey(t.seat, t.move.token)));

  return (
    <div
      className={`tl-board${placing ? ' is-placing' : ''}`}
      onClick={onClick}
      onPointerDown={onAim}
      onPointerMove={onAim}
      onPointerLeave={() => setAim(null)}
      onPointerCancel={() => setAim(null)}
      onKeyDown={onKeyDown}
    >
      <BoardArt layoutKey={layoutKey} layout={layout} me={me} seats={seatsKey} names={nameKey} teams={teams} />
      <Links layoutKey={layoutKey} layout={layout} me={me} strength={strength} lit={lit} viewBox={VIEWBOX} />
      <div className="tl-inner" ref={inner}>
        <svg className="tl-layer" viewBox={`0 0 ${GRID} ${GRID}`} aria-hidden="true">
          {plate && [`var(--tl-mark-${turnSeat! % 4})`, seatColour(turnSeat!)].map((colour, i) => (
            <rect
              key={i}
              x={plate.x - PLATE / 2 - 0.02} y={plate.y - PLATE / 2 - 0.02} width={PLATE + 0.04} height={PLATE + 0.04}
              rx=".77" fill="none" stroke={colour} strokeWidth={i ? 0.14 : 0.24}
            />
          ))}
          {spots.map((s) => (
            <g key={s.cell} transform={`translate(${s.x} ${s.y})`}>
              <rect x="-.41" y="-.41" width=".82" height=".82" rx=".17" fill="var(--surface)" stroke="var(--tl-hint)" strokeWidth=".1" />
              <path d="M-.17 0H.17M0-.17V.17" stroke="var(--tl-hint)" strokeWidth=".11" strokeLinecap="round" />
            </g>
          ))}
          <Markers markers={markers} me={me} vanishing={cue?.kind === 'vanish' ? cue.ids.join() : ''} badges={badges} />
          {picked && [picked.from, picked.to].map((c) => {
            const p = cellPoint(c, me);
            return (
              <g key={`${linkId(picked)}-${c}`} transform={`translate(${p.x} ${p.y})`} fill="none">
                <circle r=".68" stroke="var(--surface)" strokeWidth=".3" />
                <circle r=".68" stroke="var(--text)" strokeWidth=".13" />
              </g>
            );
          })}
          {targets.map((t) => (
            <Preview key={t.move.token} target={t} me={me} strong={focus === t.move.token || targets.length === 1} />
          ))}
          {aim !== null && (() => {
            const p = cellPoint(aim, me);
            return (
              <g transform={`translate(${p.x} ${p.y})`} fill="none">
                <circle r="1.35" stroke="var(--surface)" strokeWidth=".34" />
                <circle r="1.35" stroke="var(--tl-hint)" strokeWidth=".17" />
                <rect x="-.46" y="-.46" width=".92" height=".92" rx=".2" fill="var(--tl-hint)" fillOpacity=".25" />
              </g>
            );
          })()}
        </svg>
        {SEATS.flatMap((seat) => (shown.tokens[seat] ?? []).map((_, token) => {
          const key = tokenKey(seat, token);
          const pose = poses.get(key)!;
          const can = movable.has(key);
          const sunk = cue?.kind === 'trap' && cue.phase === 'laugh' && key === active;
          const lifted = key === active || (cue !== null && 'token' in cue && key === tokenKey(cue.seat, cue.token))
            || (cue?.kind === 'swap' && key === tokenKey(cue.owner, cue.ownerToken));
          return (
            <div
              key={key}
              ref={(el) => { if (el) tokenEls.current.set(key, el); else tokenEls.current.delete(key); }}
              className={`tl-token${can ? ' can-move' : ''}${lifted ? ' is-active' : ''}`}
              data-token={key}
              style={{ transform: place(pose), opacity: sunk ? 0 : 1, zIndex: lifted ? 30 : can ? 12 : 10 }}
            >
              {can && <span className="tl-halo" />}
              <TokenArt seat={seat} />
            </div>
          );
        }))}
        {shown.frozen.map((seat) => <FrozenSign key={seat} seat={seat} me={me} name={names[seat] ?? ''} />)}
        <Scene cue={cue} me={me} />
        {spots.map((s) => {
          const chosen = placing!.cells.includes(s.cell);
          return (
            <button
              key={s.cell} type="button" className="tl-hit" data-key={s.cell} aria-pressed={chosen}
              aria-label={spotLabel(s.cell, chosen, s.cell === realCell)}
              style={{ left: `${(s.x / GRID) * 100}%`, top: `${(s.y / GRID) * 100}%` }}
            />
          );
        })}
        {targets.map((t) => (
          <button
            key={t.move.token} type="button" className="tl-hit is-token" data-key={t.move.token}
            aria-label={moveLabel(t.move.token + 1, where(t.seat, t.progress), where(t.seat, t.dest.final), t.dest.slide)}
            onFocus={() => setFocus(t.move.token)}
            onBlur={() => setFocus(null)}
            onPointerEnter={() => setFocus(t.move.token)}
            onPointerLeave={() => setFocus(null)}
            style={{ left: `${(t.x / GRID) * 100}%`, top: `${(t.y / GRID) * 100}%` }}
          />
        ))}
      </div>
    </div>
  );
};

interface Target { seat: Seat; progress: number; pose: Pose; move: { token: number }; dest: ReturnType<typeof destination> }

/** Dots along the way and a ghost ring where the token will stop. */
function Preview({ target, me, strong }: { target: Target; me: Seat | null; strong: boolean }) {
  const { seat, progress, dest, move } = target;
  const dots: Pt[] = [];
  for (let p = Math.max(progress, YARD) + 1; p < dest.land; p++) dots.push(progressPose(seat, move.token, p, me));
  if (progress <= YARD) dots.length = 0;
  const entry = dest.slide ? progressPose(seat, move.token, dest.land, me) : null;
  const end = progressPose(seat, move.token, dest.final, me);
  const colour = `var(--tl-mark-${seat % 4})`;
  return (
    <g opacity={strong ? 1 : 0.92}>
      {entry && (
        <rect x={entry.x - 0.46} y={entry.y - 0.46} width=".92" height=".92" rx=".2" fill="none" stroke={colour} strokeWidth=".14" />
      )}
      {dots.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r=".17" fill={colour} stroke="var(--surface)" strokeWidth=".08" />)}
      <g transform={`translate(${end.x} ${end.y})`}>
        <circle r=".62" fill="var(--surface)" />
        <circle r=".48" fill="var(--surface)" stroke={colour} strokeWidth=".17" />
        <path d="M-.17 0L0 .17 .17 0M0-.2V.14" fill="none" stroke={`var(--tl-arrow-${seat % 4})`} strokeWidth=".11" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </g>
  );
}
