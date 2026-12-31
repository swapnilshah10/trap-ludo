// One scene per kind of moment, 1080 x 1350 units. The upper part is a bold
// colour, the lower part is the white table with the final places.
import type { ReactNode } from 'react';
import { EmblemArt } from '../board/Emblem';
import { t } from '../i18n';
import type { Seat } from '../net/protocol';
import { box } from '../ui/art/ink';
import type { Moment } from './moment';
import { Bits, Block, Character, Die, Flag, Ice, INK, Jaws, seatColour, seatDeep, Solid, SwapArrows, WHITE } from './toys';

export const WIDTH = 1080;
export const HEIGHT = 1350;
const GROUND = 905;
const SOFT = '#d5dfee';
const QUIET = '#56607f';
const ACTION = '#5b45e0';
const ACTION_DEEP = '#4231b0';

export interface Label { text: string; x: number; y: number; width: number; height: number; size: number; colour: string; turn?: number; align?: 'left' | 'center' }
export interface Scene { art: ReactNode; labels: Label[]; back: string; onBack: string }

// Dark enough for white letters, except honey, which carries ink.
const BACKS = ['#c22f20', '#0a7550', '#ffb51f', '#1f5bc4'];
/** A seat colour that nobody in the picture has, so that everybody stands out. */
function backFor(shown: Seat[]): { seat: Seat; back: string; onBack: string } {
  const seat = [3, 1, 0, 2].find((s) => !shown.includes(s)) ?? 3;
  return { seat, back: BACKS[seat]!, onBack: seat === 2 ? INK : WHITE };
}
const NIGHT = { back: INK, onBack: WHITE };

export const Table = () => (
  <>
    <path d={`M0 ${GROUND - 30}H1080V1350H0Z`} fill={WHITE} />
    {Array.from({ length: 9 }, (_, i) => <path key={i} d={box(6 + i * 120, GROUND - 14, 108, 62, 18)} fill={[2, 6].includes(i) ? SOFT : '#eaf1fa'} />)}
  </>
);
const giggle = (x: number, y: number, turn: number, size: number, colour: string): Label =>
  ({ text: t('Hee!'), x, y, width: 260, height: size * 1.3, size, colour, turn });
// The bright blue is too dark on the night colour.
const shout = (seat: Seat) => (seat === 3 ? '#7db0ff' : seatColour(seat));

function trapScene({ owner, victim, trap }: Extract<Moment, { kind: 'trap' }>): Scene {
  if (trap === 'steal') {
    return {
      ...NIGHT,
      labels: [giggle(400, 500, -8, 62, shout(owner))],
      art: (
        <>
          <Character seat={victim} mood="sad" x={262} y={GROUND + 10} size={3.5} arms="cheeks" />
          <path d="M452 640H540M428 720H520M462 800H532" stroke={WHITE} strokeWidth="16" strokeLinecap="round" opacity=".55" />
          <Character seat={owner} mood="laugh" x={740} y={GROUND + 14} size={4.5} arms="hold" tilt={9}>
            <g transform="translate(15 -20) scale(.23)"><Die x={0} y={0} size={150} pips={6} turn={-12} /></g>
            <g transform="translate(-14 -16) scale(.23)"><Die x={0} y={0} size={130} pips={5} turn={10} /></g>
          </Character>
        </>
      ),
    };
  }
  if (trap === 'swap') {
    return {
      ...NIGHT,
      labels: [giggle(420, 480, -8, 62, shout(owner))],
      art: (
        <>
          <SwapArrows y={680} />
          <Character seat={owner} mood="laugh" x={264} y={GROUND + 10} size={4.3} arms="up" />
          <Character seat={victim} mood="sad" x={820} y={GROUND + 10} size={3.8} arms="cheeks" />
        </>
      ),
    };
  }
  return {
    ...NIGHT,
    labels: [giggle(470, 424, 8, 70, shout(owner))],
    art: (
      <>
        <Character seat={owner} mood="laugh" x={318} y={GROUND + 10} size={4.7} arms="point" tilt={-3} />
        {trap === 'freeze' ? (
          <><Character seat={victim} mood="sad" x={800} y={GROUND - 6} size={3.4} arms="up" /><Ice x={800} y={GROUND + 28} w={392} h={392} /></>
        ) : (
          <Jaws x={790} y={GROUND - 4} w={216}><Character seat={victim} mood="sad" x={0} y={14} size={3.5} arms="up" /></Jaws>
        )}
      </>
    ),
  };
}

function bluffScene({ caller, owner }: Extract<Moment, { kind: 'bluff' }>): Scene {
  const { back, onBack } = backFor([caller, owner]);
  return {
    back, onBack,
    labels: [{ text: t('Fake!'), x: 640, y: 440, width: 380, height: 110, size: 92, colour: onBack, turn: 8 }],
    art: (
      <>
        <Character seat={owner} mood="sad" x={836} y={GROUND + 6} size={3.1} arms="cheeks" />
        <Flag x={510} y={GROUND + 26} seat={owner} h={190} turn={72} />
        <Character seat={caller} x={360} y={GROUND + 14} size={4.6} tilt={-2} />
      </>
    ),
  };
}

function podiumScene(order: Seat[], behind: number | null): Scene {
  const winner = order[0]!;
  const { seat: ground, back, onBack } = backFor([winner]);
  const top = 760;
  const beside = [[226, 830], [854, 856]] as const; // second and third
  return {
    back, onBack,
    labels: behind === null ? [] : [{ text: `−${behind}`, x: 50, y: 440, width: 250, height: 110, size: 96, colour: onBack, turn: -8 }],
    art: (
      <>
        {behind === null ? <Bits skip={ground} /> : <path d="M176 560Q190 640 262 600T372 520M322 508L380 510L384 566" fill="none" stroke={onBack} strokeWidth="18" strokeLinecap="round" strokeLinejoin="round" />}
        {order.slice(1, 3).map((seat, i) => {
          const [x, y] = beside[i]!;
          return <g key={seat}><Character seat={seat} mood="sad" x={x} y={y} size={2.1} arms={i ? 'cheeks' : 'down'} /><Block x={x} y={y} w={270} h={965 - y} fill={SOFT} /></g>;
        })}
        <Character seat={winner} mood="laugh" x={540} y={top + 2} size={3.3} arms="up" />
        <Block x={540} y={top} w={336} h={218} fill={seatDeep(winner)} />
        <Block x={540} y={top} w={336} h={204} fill={seatColour(winner)} />
      </>
    ),
  };
}

function teamScene(winners: Seat[], losers: Seat[]): Scene {
  const [a = 0, b = 2] = winners;
  const { seat, back, onBack } = backFor([a, b]);
  return {
    back, onBack, labels: [],
    art: (
      <>
        <Bits skip={seat} />
        {losers.map((s, i) => <Character key={s} seat={s} mood="sad" x={i ? 972 : 108} y={GROUND + 8} size={1.8} arms="cheeks" />)}
        <Character seat={a} mood="laugh" x={384} y={808} size={3.6} arms="up" tilt={-4} />
        <Character seat={b} mood="laugh" x={696} y={808} size={3.6} arms="up" tilt={4} />
        <Block x={540} y={804} w={640} h={174} fill={ACTION_DEEP} /><Block x={540} y={804} w={640} h={160} fill={ACTION} />
      </>
    ),
  };
}

function lostScene(winner: Seat, you: Seat): Scene {
  const { back, onBack } = backFor([winner, you]);
  return {
    back, onBack, labels: [],
    art: (
      <>
        <Character seat={winner} mood="laugh" x={800} y={722} size={2.7} arms="up" />
        <Block x={800} y={720} w={300} h={245} fill={SOFT} />
        <Character seat={you} mood="sad" x={350} y={GROUND + 12} size={4.6} arms="cheeks" />
      </>
    ),
  };
}

export function sceneFor(m: Moment, places: Seat[], you: Seat | null): Scene {
  switch (m.kind) {
    case 'trap': return trapScene(m);
    case 'bluff': return bluffScene(m);
    case 'comeback': return podiumScene([m.winner, ...places.filter((s) => s !== m.winner)], m.behind);
    case 'team': return teamScene(m.winners, places.filter((s) => !m.winners.includes(s)));
    case 'win': return you !== null && you !== m.winner ? lostScene(m.winner, you) : podiumScene([m.winner, ...places.filter((s) => s !== m.winner)], null);
  }
}

/** Fox against Milo, the bear who hid the flags. No other person is shown. */
export function dailyScene(rolls: number): Scene {
  return {
    back: BACKS[3]!, onBack: WHITE,
    labels: [
      { text: String(rolls), x: 378, y: 480, width: 324, height: 240, size: 260, colour: INK },
      { text: rolls === 1 ? t('roll') : t('rolls'), x: 330, y: 716, width: 420, height: 74, size: 60, colour: QUIET },
    ],
    art: (
      <>
        <Bits skip={3} />
        <Character seat={2} mood="sad" x={868} y={GROUND + 4} size={3.2} arms="cheeks" />
        <Solid fill={WHITE} deep={SOFT} edge={20} d={box(306, 456, 468, 350, 84)} />
        <Flag x={962} y={GROUND + 14} seat={2} h={150} turn={8} />
        <Character seat={0} mood="laugh" x={214} y={GROUND + 10} size={3.8} arms="up" />
        <Die x={470} y={GROUND - 26} size={104} pips={6} turn={-9} /><Die x={606} y={GROUND - 20} size={104} pips={5} turn={7} />
      </>
    ),
  };
}

export interface Place { seat: Seat; name: string; place: number }

/** The table under every scene: final places, or the streak of the daily board. */
export function footer(places: Place[], streak: number | null, link: string): { art: ReactNode; labels: Label[] } {
  const labels: Label[] = [
    { text: 'Trap Ludo', x: 56, y: 1238, width: 340, height: 76, size: 62, colour: INK, align: 'left' },
    { text: link, x: 460, y: 1246, width: 540, height: 60, size: 38, colour: WHITE },
  ];
  const width = Math.min(300, 1000 / Math.max(1, places.length));
  const middle = (i: number) => 540 + width * (i + 0.5 - places.length / 2);
  places.forEach(({ name, place }, i) => {
    labels.push({ text: name, x: middle(i) - width / 2 + 8, y: 1140, width: width - 16, height: 50, size: 36, colour: INK });
    labels.push({ text: String(place), x: middle(i) + 24, y: 1086, width: 48, height: 48, size: 32, colour: WHITE });
  });
  const flags = Math.min(7, Math.max(1, streak ?? 1));
  if (streak !== null) {
    labels.push({ text: streak === 1 ? t('Streak: 1 day') : t('Streak: {n} days', { n: streak }), x: 90, y: 1108, width: 900, height: 64, size: 50, colour: INK });
  }
  return {
    labels,
    art: (
      <>
        {places.map(({ seat, place }, i) => (
          <g key={seat}>
            <g transform={`translate(${middle(i)} 1072) scale(2.3)`}><EmblemArt seat={seat} mood={place === 1 ? 'laugh' : 'calm'} rim={false} /></g>
            <circle cx={middle(i) + 48} cy="1110" r="29" fill={WHITE} /><circle cx={middle(i) + 48} cy="1110" r="24" fill={place === 1 ? ACTION : INK} />
          </g>
        ))}
        {streak !== null && Array.from({ length: flags }, (_, i) => <Flag key={i} x={540 + (i - (flags - 1) / 2) * 88 - 20} y={1084} seat={2} h={84} />)}
        <Solid fill={ACTION} deep={ACTION_DEEP} edge={8} d={box(436, 1238, 588, 76, 28)} />
      </>
    ),
  };
}
