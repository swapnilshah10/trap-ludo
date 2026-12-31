// Pictures for the account screens, 76 x 60 unless noted, made like those of ui/art.
import type { Level } from './api-types';
import { Robot } from '../ui/art/icons';
import { Art, box, circle, Dot, Flag, GOLD, Head, INK, Line, PAPER, Pit, RED, SLATE, TEAL, Toy, WOOD, WOOD_DEEP } from '../ui/art/ink';
import type { Seat } from '../net/protocol';

const SNAKE = 'M10 51C36 57 64 50 56 38C48 26 22 36 24 21C25 13 36 11 46 14';
export const SnakeArt = () => (
  <Art box="0 0 76 60">
    <Line w={11} color="var(--snake)" d={SNAKE} />
    <path d={SNAKE} fill="none" stroke="var(--snake-spot)" strokeWidth="4" strokeLinecap="round" strokeDasharray="0.1 9" />
    <Line w={2.4} color={RED} d="M62 17H69" />
    <path d={circle(53, 15, 11, 9)} fill="var(--snake)" />
    <path d={circle(50, 12.5, 3.6) + circle(58, 12.5, 3.6)} fill={PAPER} />
    <Dot x={50.8} y={13.2} r={1.8} /><Dot x={58.8} y={13.2} r={1.8} />
    <Line w={1.8} d="M50 19Q54 21 58 18.6" />
  </Art>
);

export const LadderArt = () => (
  <Art box="0 0 76 60">
    <Line w={5} color={WOOD_DEEP} d="M21 47H45M25 35H49M29 23H53M33 11H57" />
    <Line w={6.4} color={WOOD} d="M18 56L34 5M42 56L58 5" />
  </Art>
);

// An open trap with somebody in it.
export const PitArt = ({ victim, flag }: { victim: Seat; flag?: string }) => (
  <Art box="0 0 76 60">
    <Pit x={27} y={44}><Head seat={victim} x={0} y={-15} size={38} mood="sad" /></Pit>
    {flag && <Flag x={61} y={54} fill={flag} h={36} />}
  </Art>
);

// A token leaves in a hurry.
export const KnockedArt = () => (
  <Art box="0 0 76 60">
    <Head seat={1} x={34} y={28} size={42} mood="sad" turn={-20} />
    <Line w={3} color={SLATE} d="M62 18H72M64 30H75M60 42H70" />
  </Art>
);

export const ClockArt = () => (
  <Art box="0 0 76 60">
    <path d={box(32, 1, 12, 9, 3)} fill={INK} />
    <Toy fill={GOLD} edge={3} d={circle(38, 32, 23)} />
    <path d={circle(38, 32, 16.5)} fill={PAPER} />
    <Line w={3.4} d="M38 22V32L45 37" />
  </Art>
);

export const MedalArt = () => (
  <Art box="0 0 76 60">
    <path d="M23 2H36L42 24H31Z" fill={RED} /><path d="M53 2H40L34 24H45Z" fill="var(--red-deep)" />
    <Toy fill={GOLD} edge={3} d={circle(38, 38, 16.5)} />
    <Line w={3.6} d="M34.5 34L39 30.5V46" />
  </Art>
);

// The database is asleep, and so is Bear.
export const SleepyArt = () => (
  <Art box="0 0 96 64" className="acc-sleepy">
    <Head seat={2} x={34} y={36} size={52} />
    <g className="acc-z"><Line w={3.4} color={SLATE} d="M62 26H70L62 36H70" /></g>
    <g className="acc-z"><Line w={3.6} color={SLATE} d="M75 9H86L75 23H86" /></g>
  </Art>
);

const BOTS: Record<Level, { fill: string; mouth: string; brow?: string }> = {
  easy: { fill: TEAL, mouth: 'M22 39.5Q30 46 38 39.5' },
  medium: { fill: GOLD, mouth: 'M23 41.5H37' },
  hard: { fill: RED, mouth: 'M22 43Q30 37.5 38 43', brow: 'M16 18.5L27 24M44 18.5L33 24' },
};
export const BotFace = ({ level, size = 44 }: { level: Level; size?: number }) => <Art box="3 0 54 56" size={size}><Robot {...BOTS[level]} /></Art>;

export const PeopleFace = ({ size = 44 }: { size?: number }) => (
  <Art box="0 0 54 54" size={size}><Head seat={3} x={36} y={22} size={34} /><Head seat={0} x={19} y={34} size={38} mood="laugh" /></Art>
);

// One flag for every win in a row, 16 x 30. The missing ones are only a dot.
export const StreakFlag = ({ up }: { up: boolean }) => (
  <Art box="0 0 16 30">{up ? <Flag x={3} y={28} fill={GOLD} h={24} /> : <Dot x={5} y={27} r={2.6} fill={SLATE} />}</Art>
);

// A rival looks at a flag and goes around it.
export const DodgeArt = () => (
  <Art box="0 0 76 60">
    <Flag x={50} y={52} fill={GOLD} h={40} />
    <Head seat={3} x={24} y={30} size={42} mood="sad" turn={-8} />
    <Line w={3} color={SLATE} d="M12 56Q30 62 44 57" />
  </Art>
);

// Milo and the six flags of the daily board.
export const MiloArt = () => (
  <Art box="0 0 240 104" className="acc-milo">
    {[[8, 84, 34], [32, 98, 38], [58, 82, 30], [168, 82, 30], [190, 98, 38], [216, 84, 34]].map(([x, y, h]) => <Flag key={x} x={x!} y={y!} fill={GOLD} h={h!} />)}
    <Head seat={2} x={120} y={52} size={88} mood="laugh" />
  </Art>
);
