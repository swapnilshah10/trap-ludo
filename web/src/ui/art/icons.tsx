import type { ReactNode } from 'react';
import type { Seat } from '../../net/protocol';
import { Art, BLUE, circle, Dot, GOLD, INK, Inked, Line, PAPER, Pawn, RED, TEAL } from './ink';

const icon = (paths: ReactNode) => ({ size = 24 }: { size?: number }) => <Art box="0 0 24 24" size={size}>{paths}</Art>;

export const LeaveIcon = icon(<Line d="M10 4H4V20H10M9 12H20M15.5 7L20.5 12L15.5 17" />);
export const BackIcon = icon(<Line d="M20 12H4.5M10.5 5.5L4 12L10.5 18.5" />);
export const CloseIcon = icon(<Line d="M5 5L19 19M19 5L5 19" />);
export const FaceIcon = icon(<><Line d={circle(12, 12, 9)} w={2.2} /><Dot x={8.8} y={10} r={1.5} /><Dot x={15.2} y={10} r={1.5} /><Line d="M7.8 14Q12 19 16.2 14" w={2.2} /></>);

export const ChatIcon = icon(<><Line d="M3.5 4H20.5V16H12L7 20.5V16H3.5Z" w={2.3} /><Line d="M8 8.5H16M8 11.8H13" w={2} /></>);
export const SettingsIcon = icon(<><Line d="M3 7H11M17 7H21M3 17H7M13 17H21" /><Line d={circle(14, 7, 2.8) + circle(10, 17, 2.8)} /></>);

export const FriendsArt = () => (
  <Art box="0 0 60 56">
    <g transform="translate(24 3) scale(.88)"><Pawn fill={TEAL} look={-1.5} mouth="grin" /></g>
    <g transform="translate(0 5) scale(.94)"><Pawn fill={RED} look={1.5} mouth="grin" /></g>
  </Art>
);

export const PassArt = () => (
  <Art box="0 0 60 56">
    <g transform="rotate(-9 26 30)">
      <Inked fill={RED} d="M14 6H38Q41 6 41 9V49Q41 52 38 52H14Q11 52 11 49V9Q11 6 14 6Z" />
      <path d="M15 12H37V43H15Z" fill={PAPER} stroke={INK} strokeWidth="2" />
      <path d="M15 12H26V27.5H15ZM26 27.5H37V43H26Z" fill={GOLD} />
      <Line w={2} d="M15 12H37V43H15ZM26 12V43M15 27.5H37" />
      <Line w={2.4} d="M24 47.5H28" />
    </g>
    <Line w={3} d="M44 14Q56 20 53 36M47.5 32.5L52.8 38L57.5 31" />
  </Art>
);

export const BotArt = ({ size }: { size?: number }) => (
  <Art box="0 0 60 56" {...(size ? { size } : {})}>
    <Line d="M30 13V5" /><Inked fill={RED} w={2} d={circle(30, 5, 3.4)} />
    <Line w={3} d="M50 32H55M55 25V39" />
    <Line w={3} d="M10 27V37" />
    <Inked fill={GOLD} d="M14 14H46Q49 14 49 17V46Q49 49 46 49H14Q11 49 11 46V17Q11 14 14 14Z" />
    <path d={circle(22, 27, 6) + circle(38, 27, 6)} fill={PAPER} stroke={INK} strokeWidth="2" />
    <Dot x={23.5} y={27} r={2.4} /><Dot x={39.5} y={27} r={2.4} />
    <path d="M19 38H41V44H19Z" fill={PAPER} stroke={INK} strokeWidth="2" />
    <Line w={1.8} d="M24.5 38V44M30 38V44M35.5 38V44" />
  </Art>
);

// One marker of a player: planted, or already gone.
export const FlagArt = ({ seat, up }: { seat: Seat; up: boolean }) => (
  <Art box="0 0 16 18" size={16}>
    {up ? (
      <><Inked fill={`var(--seat-${seat})`} w={1.8} off={0.8} d="M4 2L14 5.5L4 9Z" /><Line w={2} d="M4 2V16" /><Line w={2} d="M1.5 16.5H8" /></>
    ) : (
      <Line w={1.6} d="M2 16.5H9M3.5 13L7.5 9M7.5 13L3.5 9" />
    )}
  </Art>
);

// Pictures for the how-to-play cards, 72 x 60.
const die = (x: number, y: number, pips: [number, number][], fill: string) => (
  <><Inked fill={fill} d={`M${x + 3} ${y}H${x + 25}Q${x + 28} ${y} ${x + 28} ${y + 3}V${y + 25}Q${x + 28} ${y + 28} ${x + 25} ${y + 28}H${x + 3}Q${x} ${y + 28} ${x} ${y + 25}V${y + 3}Q${x} ${y} ${x + 3} ${y}Z`} />
    {pips.map(([a, b]) => <Dot key={`${a}-${b}`} x={x + a} y={y + b} r={2.8} />)}</>
);

export const TwoDiceArt = () => (
  <Art box="0 0 76 60">
    <g transform="rotate(-7 20 30)">{die(6, 14, [[7, 6], [7, 14], [7, 22], [21, 6], [21, 14], [21, 22]], GOLD)}</g>
    <g transform="rotate(8 56 32)">{die(42, 18, [[8, 8], [20, 20]], PAPER)}</g>
    <Line w={4} color={RED} d="M44 18L70 47M70 18L44 47" />
  </Art>
);

export const SnakeLadderArt = () => (
  <Art box="0 0 76 60">
    <Line w={8.5} d="M10 54L24 6M27 54L41 6" /><Line w={3.6} color={GOLD} d="M10 54L24 6M27 54L41 6" />
    <Line w={7} d="M15 45H29M19 32H33M23 19H37" /><Line w={2.6} color={GOLD} d="M15.6 45H28.6M19.6 32H32.6M23.6 19H36.6" />
    <g fill="none" strokeLinecap="round">
      <path d="M46 52C66 52 68 42 56 36C44 30 50 18 60 18" stroke={INK} strokeWidth="13" />
      <path d="M46 52C66 52 68 42 56 36C44 30 50 18 60 18" stroke="var(--snake)" strokeWidth="8.4" />
      <path d="M46 52C66 52 68 42 56 36C44 30 50 18 60 18" stroke="var(--snake-spot)" strokeWidth="3" strokeDasharray="1 8" />
    </g>
    <Inked fill="var(--snake)" d={circle(60, 13, 9.5, 8)} />
    <path d={circle(57, 11, 2.8) + circle(64, 11, 2.8)} fill={PAPER} stroke={INK} strokeWidth="1.2" />
    <Dot x={57} y={11.6} r={1.3} /><Dot x={64} y={11.6} r={1.3} />
    <Line w={1.8} d="M56 16.4Q60 19 65 16.4" />
  </Art>
);

const Pit = ({ x, real }: { x: number; real?: boolean }) => (
  <g transform={`translate(${x} 0)`}>
    <path d={circle(11, 45, 11, 6.5)} fill={INK} />
    {real && <path d="M3 44L5.6 49L8.3 44L11 49L13.7 44L16.4 49L19 44Z" fill={PAPER} />}
    <Line w={2.6} d="M11 42V14" />
    <Inked fill={real ? RED : PAPER} d="M11 15L24 20.5L11 26Z" />
  </g>
);

export const ThreePitsArt = () => <Art box="0 0 76 60"><Pit x={0} /><Pit x={26} real /><Pit x={51} /></Art>;

export const HomeArt = () => (
  <Art box="0 0 76 60">
    <Inked fill={BLUE} d="M8 30L38 6L68 30Z" />
    <Inked fill={PAPER} d="M15 30H61V55H15Z" />
    <path d="M27 55V41Q38 30 49 41V55Z" fill={INK} />
    <g transform="translate(24 27) scale(.56)"><Pawn fill={RED} mouth="grin" /></g>
    <g transform="translate(38 27) scale(.56)"><Pawn fill={RED} mouth="grin" /></g>
  </Art>
);
