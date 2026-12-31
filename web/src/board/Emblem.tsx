// The cast: Fox, Frog, Bear and Bunny. One head per seat, used for avatars,
// tokens and the trap scene. All four share one construction: a rounded head
// with a darker lower edge, big eyes with lids, a light muzzle, one highlight.
import type { FC, ReactNode } from 'react';
import { t } from '../i18n';
import type { Seat } from '../net/protocol';

export type Mood = 'calm' | 'laugh' | 'sad';

const INK = 'var(--ink)';
const WHITE = '#fff';
const TONGUE = '#ff8a8a';

export const castName = (seat: Seat) => [t('Fox'), t('Frog'), t('Bear'), t('Bunny')][seat % 4];
/** Seat colour of the board and of other large areas. It is a little brighter in the dark. */
export const seatColour = (seat: Seat) => `var(--seat-${seat})`;
/** Colour of the animal itself, the same in both themes. */
const TOY = ['#f2503f', '#12a06e', '#ffb51f', '#2e77f0'];
export const toyColour = (seat: Seat) => TOY[seat % 4];
/** Darker shade of each seat colour, for lower edges and small details. */
const DEEP = ['#c22f20', '#0a7550', '#d98500', '#1f5bc4'];
export const seatDeep = (seat: Seat) => DEEP[seat % 4];

// Outlines in a -24..24 box: [ears, head]. They also make the one-colour glyphs.
const FOX_EAR = 'M-18.6 5C-20.6-5-20.8-14.5-19.2-20.2-18.6-22.6-16-23.2-14.2-21.6-9.4-17.4-5.4-12.4-3.6-7Z';
const FOX_HEAD = 'M0-9.6C10-9.6 17.6-5 19.8 3.2 21.4 9.6 17.4 13.8 11.8 17.4 7.6 20.2 4 22 0 22S-7.6 20.2-11.8 17.4C-17.4 13.8-21.4 9.6-19.8 3.2-17.6-5-10-9.6 0-9.6Z';
const FROG_EYES = 'M-20-9.4A9.2 9.2 0 1 1-1.6-9.4 9.2 9.2 0 1 1-20-9.4ZM1.6-9.4A9.2 9.2 0 1 1 20-9.4 9.2 9.2 0 1 1 1.6-9.4Z';
const FROG_HEAD = 'M0-8C14-8 22.4-2.4 22.4 6.8 22.4 16.4 13.4 21.6 0 21.6S-22.4 16.4-22.4 6.8C-22.4-2.4-14-8 0-8Z';
const BEAR_EARS = 'M-22.4-10.6A8.4 8.4 0 1 1-5.6-10.6 8.4 8.4 0 1 1-22.4-10.6ZM5.6-10.6A8.4 8.4 0 1 1 22.4-10.6 8.4 8.4 0 1 1 5.6-10.6Z';
const BEAR_HEAD = 'M0-14.4C12.4-14.4 20.4-7 20.4 3.8 20.4 15 12.2 22 0 22S-20.4 15-20.4 3.8C-20.4-7-12.4-14.4 0-14.4Z';
const BUNNY_EAR = 'M-13.6-2C-16-9-16.6-16.4-14.8-21-13.2-24.6-8.4-24.6-6.6-21-4.6-16.6-3.4-9.4-2.6-3Z';
const BUNNY_HEAD = 'M0-6.4C11-6.4 18.2-.4 18.2 8 18.2 17 11 22 0 22S-18.2 17-18.2 8C-18.2-.4-11-6.4 0-6.4Z';
const BUNNY_FOLD = 'M2.6-3C2.8-10 4.4-17.4 9-20.4 13.6-23.4 20.8-19.8 22.2-13.4 23-9.6 20-7.4 17.4-9.4 15.6-10.8 14.6-12.6 13.4-12 12-11 12.6-6 12.4-1.6Z';
const mirror = <T,>(draw: (key: number) => T) => [draw(1), draw(-1)];

/** Sad ears hang. */
const earTurn = (seat: Seat, mood: Mood) => (mood !== 'sad' ? 0 : seat === 0 ? -16 : seat === 3 ? -24 : 0);

/** The outline alone, in one colour. */
export function Silhouette({ seat, mood = 'calm' }: { seat: Seat; mood?: Mood }) {
  switch (seat % 4) {
    case 0: return <>{mirror((k) => <path key={k} d={FOX_EAR} transform={`scale(${k} 1) rotate(${earTurn(0, mood)} -11 -4)`} />)}<path d={FOX_HEAD} /></>;
    case 1: return <><path d={FROG_EYES} /><path d={FROG_HEAD} /></>;
    case 2: return <><path d={BEAR_EARS} /><path d={BEAR_HEAD} /></>;
    default: return <><path d={BUNNY_EAR} transform={`rotate(${earTurn(3, mood)} -8 -3)`} /><path d={BUNNY_FOLD} /><path d={BUNNY_HEAD} /></>;
  }
}

/** Sign on a seat colour: white or ink, whichever is easier to see. */
export const glyphFill = (seat: Seat) => `var(--tl-on-${seat % 4})`;

/** One-colour head in a -10..10 box, for dice, start cells and empty slots. */
export const Glyph = ({ seat, fill = WHITE }: { seat: Seat; fill?: string }) => (
  <g transform="scale(.42)" fill={fill}><Silhouette seat={seat} /></g>
);

interface EyeProps { x: number; y: number; r: number; lid?: number; tilt?: number; look?: number; skin: string; edge: string; big?: boolean }

/** A round eye. `lid` is the share covered from above; `tilt` slants the lid. */
function Eye({ x, y, r, lid = 0, tilt = 0, look = 0, skin, edge, big }: EyeProps) {
  const ry = r * 1.1;
  const cut = -ry + 2 * ry * lid;
  const half = r * Math.sqrt(Math.max(0, 1 - (cut / ry) ** 2));
  const p = r * (big ? 0.74 : 0.64);
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse rx={r} ry={ry} fill={WHITE} />
      <ellipse cx={look} cy={big ? 0.3 : 0.5} rx={p} ry={p * 1.14} fill={INK} />
      <circle cx={look + p * 0.36} cy={big ? -p * 0.45 : -p * 0.12} r={p * 0.34} fill={WHITE} />
      {big && <circle cx={look - p * 0.36} cy={p * 0.6} r={p * 0.2} fill={WHITE} />}
      {lid > 0 && (
        <g transform={`rotate(${tilt})`}>
          <path d={`M${-half * 1.08} ${cut}A${r * 1.08} ${ry * 1.08} 0 ${lid > 0.5 ? 1 : 0} 1 ${half * 1.08} ${cut}Z`} fill={skin} stroke={skin} strokeWidth=".6" />
          <path d={`M${-half * 1.05} ${cut}H${half * 1.05}`} stroke={edge} strokeWidth="1.5" strokeLinecap="round" />
        </g>
      )}
    </g>
  );
}

/** Both eyes, for every mood. The giggle squeezes them shut under wicked brows. */
function Eyes({ mood, seat, x, y, r, lid = 0, tilt = 0, look = 0 }: {
  mood: Mood; seat: Seat; x: number; y: number; r: number; lid?: number; tilt?: number; look?: number;
}) {
  const skin = toyColour(seat);
  const edge = seatDeep(seat);
  if (mood === 'laugh') {
    return (
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {mirror((k) => (
          <g key={k} transform={`scale(${k} 1) translate(${-x} ${y})`}>
            <path d={`M${-r * 0.95} ${r * 0.5}Q${r * 0.1} ${-r * 1.05} ${r * 0.95} ${r * 0.6}`} stroke={INK} strokeWidth="2.7" />
            <path d={seat === 1 ? 'M-4.2-6.6L4.4-4.2' : `M${-r * 0.95} ${-r * 1.25}L${r * 0.8} ${-r * 0.72}`} stroke={edge} strokeWidth="2.3" />
          </g>
        ))}
      </g>
    );
  }
  const sad = mood === 'sad';
  return (
    <>
      <Eye x={-x} y={y} r={r} lid={sad ? 0.2 : lid} tilt={sad ? -20 : tilt} look={sad ? 0.4 : look} skin={skin} edge={edge} big={sad} />
      <Eye x={x} y={y} r={r} lid={sad ? 0.2 : lid} tilt={sad ? 20 : -tilt} look={sad ? -0.4 : look} skin={skin} edge={edge} big={sad} />
      {sad && <path d={`M${x + r * 0.5} ${y + r * 0.9}c2.6 3.2 2.5 6.4 0 6.4s-2.6-3.2 0-6.4Z`} fill="#8fd0ff" stroke={WHITE} strokeWidth=".8" />}
    </>
  );
}

const line = { fill: 'none', stroke: INK, strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

/** Open grin: `w` half width, `h` depth, with a row of teeth. */
const Grin = ({ y, w, h, children }: { y: number; w: number; h: number; children?: ReactNode }) => (
  <g transform={`translate(0 ${y})`}>
    <path d={`M${-w} 0Q0 ${h * 0.28} ${w} 0C${w} ${h * 0.75} ${w * 0.55} ${h} 0 ${h}S${-w} ${h * 0.75} ${-w} 0Z`} fill={INK} stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
    <path d={`M${-w * 0.56} ${h * 0.82}Q0 ${h * 0.36} ${w * 0.56} ${h * 0.82}Q0 ${h * 1.12} ${-w * 0.56} ${h * 0.82}Z`} fill={TONGUE} />
    {children}
  </g>
);

/** Head with its darker lower edge. */
const Head = ({ d, seat }: { d: string; seat: Seat }) => (
  <>
    <path d={d} fill={seatDeep(seat)} />
    <path d={d} fill={toyColour(seat)} transform="translate(0 -.85) scale(1.004 .965)" />
  </>
);
const Shine = ({ x, y, r = -24 }: { x: number; y: number; r?: number }) => (
  <ellipse cx={x} cy={y} rx="3.6" ry="1.7" fill={WHITE} opacity=".5" transform={`rotate(${r} ${x} ${y})`} />
);

function Fox({ mood }: { mood: Mood }) {
  const droop = earTurn(0, mood);
  return (
    <>
      {mirror((k) => (
        <g key={k} transform={`scale(${k} 1) rotate(${droop} -11 -4)`}>
          <path d={FOX_EAR} fill={toyColour(0)} />
          <path d="M-16.4-4C-17.4-10-17.4-15-16.6-18.4-12.6-15-9.4-11.4-7.6-7.6Z" fill={seatDeep(0)} stroke={seatDeep(0)} strokeWidth="1" strokeLinejoin="round" />
        </g>
      ))}
      <Head d={FOX_HEAD} seat={0} />
      <path d="M-19.9 6.2C-13.6 3.8-6.4 5.6-3 10-1.6 11.8 1.6 11.8 3 10 6.4 5.6 13.6 3.8 19.9 6.2 20 10.6 16.6 13.6 11.6 16.6 7.4 19.2 4 20.6 0 20.6S-7.4 19.2-11.6 16.6C-16.6 13.6-20 10.6-19.9 6.2Z" fill={WHITE} />
      <Shine x={-8.4} y={-5.4} />
      <Eyes mood={mood} seat={0} x={8.6} y={2.6} r={4.7} lid={0.36} tilt={13} look={0.9} />
      {mood === 'laugh' && <Grin y={12.2} w={6.6} h={7}><path d="M-5 .6L-3.6 3.6-2 1.2Z" fill={WHITE} /><path d="M5 .6L3.6 3.6 2 1.2Z" fill={WHITE} /></Grin>}
      {mood === 'calm' && <path d="M0 12.2V13.4C1.4 16.8 6.4 16.6 8.4 12.6M0 13.4C-.7 15.2-2.4 15.9-3.9 15.1" {...line} />}
      {mood === 'sad' && <path d="M-3.4 17Q0 13.6 3.4 17" {...line} />}
      <path d="M-3.1 8.8C-3.1 7.4 3.1 7.4 3.1 8.8 3.1 10.6 1 12.4 0 12.4S-3.1 10.6-3.1 8.8Z" fill={INK} />
    </>
  );
}

function Frog({ mood }: { mood: Mood }) {
  return (
    <>
      <path d={FROG_EYES} fill={toyColour(1)} />
      <Head d={FROG_HEAD} seat={1} />
      <path d="M-20.4 9.6C-12 13.6 12 13.6 20.4 9.6 18.6 16.8 11.4 20 0 20S-18.6 16.8-20.4 9.6Z" fill="#8fe0b4" />
      {mirror((k) => <ellipse key={k} cx={16.6 * k} cy="4.4" rx="2.9" ry="1.9" fill="#ff9d8a" opacity=".85" />)}
      <Eyes mood={mood} seat={1} x={10.6} y={-9} r={6.1} lid={0.14} tilt={-6} look={-0.6} />
      <circle cx="-2.4" cy="2.2" r=".95" fill={seatDeep(1)} /><circle cx="2.4" cy="2.2" r=".95" fill={seatDeep(1)} />
      {mood === 'laugh' && <Grin y={6.8} w={14.6} h={11.4} />}
      {mood === 'calm' && <path d="M-17 6.8C-12.6 14.4 12.6 14.4 17 6.8" {...line} strokeWidth={2} />}
      {mood === 'sad' && <path d="M-12.4 13.8C-8 8 8 8 12.4 13.8" {...line} strokeWidth={2} />}
    </>
  );
}

function Bear({ mood }: { mood: Mood }) {
  return (
    <>
      <path d={BEAR_EARS} fill={toyColour(2)} />
      {mirror((k) => <circle key={k} cx={14 * k} cy="-10.4" r="4.4" fill={seatDeep(2)} />)}
      <Head d={BEAR_HEAD} seat={2} />
      <Shine x={-8.6} y={-9.2} />
      <Eyes mood={mood} seat={2} x={9.4} y={-.6} r={4.5} lid={0.5} tilt={-5} />
      <ellipse cy="12" rx="11.4" ry="8.4" fill="#fff1cf" />
      {mood === 'laugh' && <Grin y={11.4} w={7.4} h={7.4}><path d="M-3.4 1.2H3.4V2.4Q0 3.6-3.4 2.4Z" fill={WHITE} /></Grin>}
      {mood === 'calm' && <path d="M0 9.4V12.6C-1 15-4 15.2-5.6 13.4M0 12.6C1 15 4 15.2 5.6 13.4" {...line} />}
      {mood === 'sad' && <path d="M0 9.4V12M-4.2 16.4Q0 12 4.2 16.4" {...line} />}
      <path d="M-4.8 6.8C-4.8 4.4 4.8 4.4 4.8 6.8 4.8 9 2 10.8 0 10.8S-4.8 9-4.8 6.8Z" fill={INK} />
      <ellipse cx="-1.4" cy="6.4" rx="1.4" ry=".65" fill={WHITE} opacity=".7" />
    </>
  );
}

function Bunny({ mood }: { mood: Mood }) {
  const inner = '#ffb3c1';
  return (
    <>
      <g transform={`rotate(${earTurn(3, mood)} -8 -3)`}>
        <path d={BUNNY_EAR} fill={toyColour(3)} />
        <path d="M-10.8-5C-12.8-11-13.4-16.4-12.2-19.4-11.2-21.6-9.8-21.4-8.9-19-7.6-15.4-6.6-10-6-5Z" fill={inner} stroke={inner} strokeWidth="1" strokeLinejoin="round" />
      </g>
      <path d={BUNNY_FOLD} fill={toyColour(3)} />
      <path d="M9-20.4C13.6-23.4 20.8-19.8 22.2-13.4 23-9.6 20-7.4 17.4-9.4 14.8-11.4 14.6-15.6 9-20.4Z" fill={seatDeep(3)} />
      <Head d={BUNNY_HEAD} seat={3} />
      <Shine x={-5.4} y={-3.6} r={-14} />
      {mirror((k) => <ellipse key={k} cx={14 * k} cy="12.4" rx="2.4" ry="1.6" fill={inner} opacity=".8" />)}
      <Eyes mood={mood} seat={3} x={8.6} y={5.6} r={4.8} look={0.3} />
      {mirror((k) => <ellipse key={k} cx={4.3 * k} cy="14.8" rx="5.2" ry="4.3" fill={WHITE} />)}
      <ellipse cy="15.6" rx="4" ry="3.5" fill={WHITE} />
      {mood === 'laugh' ? (
        <Grin y={13.4} w={6} h={6.8}><path d="M-2.9 .6H-.2V3.4Q-1.5 4.2-2.9 3.4ZM.2 .6H2.9V3.4Q1.5 4.2 .2 3.4Z" fill={WHITE} /></Grin>
      ) : (
        <>
          {/* two front teeth under the lip */}
          {mood === 'calm' && <path d="M-2.8 15.8H2.8V18.9Q2.8 20.4 1.3 20.4H-1.3Q-2.8 20.4-2.8 18.9Z" fill={WHITE} stroke={INK} strokeWidth=".95" strokeLinejoin="round" />}
          {mood === 'calm' && <path d="M0 16V20" stroke={INK} strokeWidth=".8" />}
          <path d={mood === 'calm' ? 'M0 12.6V14.2C-1 16.7-4.6 16.7-5.9 14.4M0 14.2C1 16.7 4.6 16.7 5.9 14.4' : 'M0 12.6V14.6M-3.6 18.2Q0 14.2 3.6 18.2'} {...line} strokeWidth={1.6} />
        </>
      )}
      <path d="M-2.5 10.9C-2.5 9.7 2.5 9.7 2.5 10.9 2.5 12.2 1 13.2 0 13.2S-2.5 12.2-2.5 10.9Z" fill="#ff7f94" />
    </>
  );
}

const ART = [Fox, Frog, Bear, Bunny];

/**
 * The head as a group in a -24..24 box, for use inside another SVG. In the dark
 * theme it has a thin light rim, unless something light is behind it already.
 */
export function EmblemArt({ seat, mood = 'calm', rim = true }: { seat: Seat; mood?: Mood; rim?: boolean }): ReactNode {
  const Art = ART[seat % 4];
  return (
    <>
      {rim && <g fill="none" stroke="var(--rim)" strokeWidth="1.8" strokeLinejoin="round"><Silhouette seat={seat} mood={mood} /></g>}
      <Art mood={mood} />
    </>
  );
}

// Middle and size of the eyes in the laugh, for the mask below.
const EYES = [[8.6, 2.6, 4.7], [10.6, -9, 6.1], [9.4, -0.6, 4.5], [8.6, 5.6, 4.8]];

/** A burglar's mask that fits every head, with holes around the eyes. */
export function Mask({ seat }: { seat: Seat }) {
  const [x, y, r] = EYES[seat % 4];
  const h = r * 1.62;
  const w = x + r * 1.75;
  const hole = (cx: number) => `M${cx - r * 1.2} ${y}a${r * 1.2} ${r * 1.08} 0 1 0 ${r * 2.4} 0a${r * 1.2} ${r * 1.08} 0 1 0 ${-r * 2.4} 0Z`;
  return (
    <g fill={INK} stroke={INK} strokeWidth="1" strokeLinejoin="round">
      <path d={`M${w - 1} ${y - 1}L${w + 7} ${y - 5}L${w + 5} ${y + 0.4}L${w + 7.6} ${y + 4}Z`} />
      <path fillRule="evenodd" d={`M${-w} ${y}C${-w} ${y - h * 1.1} ${-x * 0.5} ${y - h} 0 ${y - h * 0.62}C${x * 0.5} ${y - h} ${w} ${y - h * 1.1} ${w} ${y}C${w} ${y + h * 1.1} ${x * 0.5} ${y + h} 0 ${y + h * 0.4}C${-x * 0.5} ${y + h} ${-w} ${y + h * 1.1} ${-w} ${y}Z${hole(-x)}${hole(x)}`} />
    </g>
  );
}

export const Emblem: FC<{ seat: Seat; size?: number; mood?: Mood }> = ({ seat, size = 48, mood = 'calm' }) => (
  <svg width={size} height={size} viewBox="-24 -24 48 48" aria-hidden="true" focusable="false" style={{ display: 'block', overflow: 'visible' }}>
    <EmblemArt seat={seat} mood={mood} />
  </svg>
);
