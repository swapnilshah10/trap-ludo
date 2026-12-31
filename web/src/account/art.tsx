// Pictures for the account screens, 76 x 60 unless noted, in the print of ui/art.
import type { Level } from './api-types';
import { Art, circle, Dot, GOLD, INK, Inked, Line, PAPER, Pawn, RED, TEAL } from '../ui/art/ink';

export const SnakeArt = () => {
  const body = 'M12 50C36 56 64 50 56 37C48 25 22 35 24 20C25 12 36 10 46 14';
  return (
    <Art box="0 0 76 60">
      <g fill="none" strokeLinecap="round">
        <path d={body} stroke={INK} strokeWidth="13" />
        <path d={body} stroke={RED} strokeWidth="8.4" />
        <path d={body} stroke={GOLD} strokeWidth="3.4" strokeDasharray="1 8" />
      </g>
      <Line w={2} color={RED} d="M61 17H68M68 17L72 14M68 17L72 20" />
      <Inked fill={RED} d={circle(52, 15, 10, 8)} />
      <path d={circle(49, 12.5, 2.9) + circle(56.5, 12.5, 2.9)} fill={PAPER} stroke={INK} strokeWidth="1.2" />
      <Dot x={50} y={13} r={1.4} /><Dot x={57.5} y={13} r={1.4} />
      <Line w={1.8} d="M48 18.4Q53 21 58 17.8" />
    </Art>
  );
};

export const LadderArt = () => (
  <Art box="0 0 76 60">
    <Line w={8.5} d="M18 56L34 5M42 56L58 5" /><Line w={3.8} color={GOLD} d="M18 56L34 5M42 56L58 5" />
    <Line w={7.4} d="M20 48H46M24 35H50M28 22H54M32 10H58" /><Line w={2.8} color={GOLD} d="M21 48H45M25 35H49M29 22H53M33 10H57" />
    <Line w={2} color={TEAL} d="M17 46L25 50M39 46L47 50M25 20L33 24M49 20L57 24" />
  </Art>
);

// An open trap with somebody in it.
export const PitArt = ({ victim, flag }: { victim: string; flag?: string }) => (
  <Art box="0 0 76 60">
    <path d={circle(26, 45, 24, 12)} fill={INK} />
    <g transform="translate(11 -1) scale(.76)"><Pawn fill={victim} /></g>
    <path d="M4 44L9 55L14 45L20 57L26 46L32 57L38 45L43 55L48 44Q46 58 26 58Q6 58 4 44Z" fill={PAPER} stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
    {flag && <><Line w={2.6} d="M63 54V22" /><Inked fill={flag} d="M63 23L49 28.5L63 34Z" /><Line w={2.4} d="M55 55H71" /></>}
  </Art>
);

// A token leaves in a hurry.
export const KnockedArt = () => (
  <Art box="0 0 76 60">
    <g transform="rotate(-24 40 28) translate(26 2) scale(.96)"><Pawn fill={TEAL} /></g>
    <Line w={2.8} d="M64 18H74M66 30H76M62 42H71" />
    <path d="M4 55H40" stroke={INK} strokeWidth="2.6" strokeDasharray="6 6" strokeLinecap="round" />
  </Art>
);

export const ClockArt = () => (
  <Art box="0 0 76 60">
    <Inked fill={RED} d="M31 2H45V8H31Z" />
    <Inked fill={GOLD} d={circle(38, 33, 24)} />
    <path d={circle(38, 33, 17)} fill={PAPER} stroke={INK} strokeWidth="2" />
    <Line w={3} d="M38 22V33L46 38" /><Dot x={38} y={33} r={2.6} />
  </Art>
);

export const MedalArt = () => (
  <Art box="0 0 76 60">
    <Inked fill={RED} d="M24 2H36L43 24H32ZM52 2H40L33 24H44Z" />
    <Inked fill={GOLD} d={circle(38, 40, 17)} />
    <Line w={3} d="M40.5 31L34 41H42L36.5 50" />
  </Art>
);

// The database is asleep, and so is this token.
export const SleepyArt = () => (
  <Art box="0 0 96 64" className="acc-sleepy">
    <g transform="translate(20 10)">
      <Inked fill={TEAL} d="M12 24C12 33 6 37 5 49H35C34 37 28 33 28 24Z" />
      <Inked fill={TEAL} d={circle(20, 15, 11.5)} />
      <Line w={2} d="M12.5 14Q15.5 17 18.5 14M22 14Q25 17 28 14" />
      <ellipse cx={20.5} cy={21.4} rx={2} ry={1.6} fill={INK} />
    </g>
    <g className="acc-z"><Line w={2.8} d="M56 28H64L56 38H64" /></g>
    <g className="acc-z"><Line w={3} d="M69 11H80L69 25H80" /></g>
  </Art>
);

const BOTS: Record<Level, { fill: string; mouth: string; brow?: string }> = {
  easy: { fill: TEAL, mouth: 'M20 40Q30 47 40 40' },
  medium: { fill: GOLD, mouth: 'M20 42H40' },
  hard: { fill: RED, mouth: 'M18 44L22 39L26 44L30 39L34 44L38 39L42 44', brow: 'M14 18L25 22M46 18L35 22' },
};
export const BotFace = ({ level, size = 44 }: { level: Level; size?: number }) => {
  const { fill, mouth, brow } = BOTS[level];
  return (
    <Art box="4 0 52 54" size={size}>
      <Line d="M30 13V6" /><Dot x={30} y={5} r={3.6} />
      <Inked fill={fill} d="M14 13H46Q49 13 49 16V48Q49 51 46 51H14Q11 51 11 48V16Q11 13 14 13Z" />
      <path d={circle(22, 28, 5.4) + circle(38, 28, 5.4)} fill={PAPER} stroke={INK} strokeWidth="2" />
      <Dot x={23} y={28.5} r={2.3} /><Dot x={37} y={28.5} r={2.3} />
      {brow && <Line w={3} d={brow} />}
      <Line w={2.6} d={mouth} />
    </Art>
  );
};

export const PeopleFace = ({ size = 44 }: { size?: number }) => (
  <Art box="0 0 52 54" size={size}>
    <g transform="translate(18 0) scale(.86)"><Pawn fill={GOLD} look={-1.5} mouth="grin" /></g>
    <g transform="translate(-2 4) scale(.96)"><Pawn fill={RED} look={1.5} mouth="grin" /></g>
  </Art>
);

// One match for every win in a row, 14 x 46. A burnt-out row keeps its sticks.
export const Match = ({ lit }: { lit: boolean }) => (
  <Art box="0 0 14 46">
    <path d="M5.4 16H8.6V45H5.4Z" fill={PAPER} stroke={INK} strokeWidth="1.4" />
    {lit && <path d="M7 0C12 6 13.4 9 12.4 13C11.6 16.6 9.6 18 7 18C4.4 18 2.4 16.6 1.6 13C1 9.6 4 7 7 0Z" fill={GOLD} stroke={INK} strokeWidth="1.4" strokeLinejoin="round" />}
    <ellipse cx="7" cy="14.4" rx="2.9" ry="3.8" fill={lit ? RED : INK} stroke={INK} strokeWidth="1.2" />
  </Art>
);
