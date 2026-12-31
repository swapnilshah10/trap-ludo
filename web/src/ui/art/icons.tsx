import type { ReactNode } from 'react';
import { Art, BLUE, box, circle, Dot, Flag, GOLD, Head, INK, Line, OUTLINE, PAPER, PIT, Pit, RED, RIM, SLATE, TEAL, Toy, WOOD, WOOD_DEEP } from './ink';

// Icons take the colour of the text around them.
const Stroke = ({ d, w }: { d: string; w?: number }) => <Line d={d} w={w} color="currentColor" />;
const icon = (paths: ReactNode) => ({ size = 24 }: { size?: number }) => <Art box="0 0 24 24" size={size}>{paths}</Art>;

export const LeaveIcon = icon(<Stroke d="M10 4H4V20H10M9 12H20M15.5 7L20.5 12L15.5 17" />);
export const BackIcon = icon(<Stroke d="M20 12H4.5M10.5 5.5L4 12L10.5 18.5" />);
export const CloseIcon = icon(<Stroke d="M5 5L19 19M19 5L5 19" />);
export const FaceIcon = icon(<><Stroke d={circle(12, 12, 9)} w={2.2} /><Dot fill="currentColor" x={8.8} y={10} r={1.5} /><Dot fill="currentColor" x={15.2} y={10} r={1.5} /><Stroke d="M7.8 14Q12 19 16.2 14" w={2.2} /></>);

export const NextIcon = icon(<Stroke d="M8.5 5L16 12L8.5 19" />);
export const ClockIcon = icon(<><Stroke d={circle(12, 13.5, 8)} w={2.4} /><Stroke d="M12 9V13.5L15 15.5M9.5 2.5H14.5" w={2.4} /></>);
export const SwapIcon = icon(<Stroke d="M4 8.5H19M15 4L19.5 8.5L15 13M20 16H5M9 11.5L4.5 16L9 20.5" w={2.2} />);
/** The share sign of iPhone and iPad, so that people can find it. */
export const ShareIosIcon = icon(<Stroke d="M12 15V3M7.5 7L12 2.8L16.5 7M8 10.5H5V21.5H19V10.5H16" w={2} />);

export const ChatIcon = icon(<><Stroke d="M3.5 4H20.5V16H12L7 20.5V16H3.5Z" w={2.3} /><Stroke d="M8 8.5H16M8 11.8H13" w={2} /></>);
export const SettingsIcon = icon(<><Stroke d="M3 7H11M17 7H21M3 17H7M13 17H21" /><Stroke d={circle(14, 7, 2.8) + circle(10, 17, 2.8)} /></>);

export const FriendsArt = () => (
  <Art box="0 0 60 56"><Head seat={1} x={40} y={22} size={36} /><Head seat={0} x={21} y={34} size={42} mood="laugh" /></Art>
);

export const PassArt = () => (
  <Art box="0 0 60 56">
    <g transform="rotate(-9 26 30)">
      <path d={box(10, 4, 32, 50, 8)} fill="none" stroke={RIM} strokeWidth="1.5" />
      <Toy fill={INK} edge={2} d={box(11, 5, 30, 46, 7)} />
      <path d={box(14.5, 9, 23, 38, 4)} fill={PAPER} />
      <path d={box(16.5, 11.5, 8.5, 15, 2)} fill={RED} /><path d={box(27, 11.5, 8.5, 15, 2)} fill={TEAL} />
      <path d={box(16.5, 29, 8.5, 15, 2)} fill={GOLD} /><path d={box(27, 29, 8.5, 15, 2)} fill={BLUE} />
    </g>
    <Line w={3.4} color={OUTLINE} d="M46 13Q57 20 53.5 35M48 31.5L53 37L58.5 31.5" />
  </Art>
);

// The bots are toys as well. The mouth and brows show the level.
export const Robot = ({ fill = SLATE, mouth = 'M22 40Q30 45 38 40', brow }: { fill?: string; mouth?: string; brow?: string }) => (
  <>
    <Line w={3.4} d="M30 14V7" color={SLATE} /><Dot x={30} y={5} r={4} fill={GOLD} />
    <path d={box(6, 24, 7, 13, 3) + box(47, 24, 7, 13, 3)} fill={OUTLINE} />
    <Toy fill={fill} edge={4} round={0} d={box(10, 12, 40, 37, 12)} />
    <path d={box(14.5, 18.5, 31, 16.5, 8)} fill={INK} />
    <Dot x={23} y={26.8} r={4} fill={PAPER} /><Dot x={37} y={26.8} r={4} fill={PAPER} />
    {brow && <Line w={3.4} color={fill} d={brow} />}
    <Line w={3} d={mouth} />
  </>
);

export const BotArt = ({ size }: { size?: number }) => (
  <Art box="0 0 60 56" {...(size ? { size } : {})}><Robot /></Art>
);

// Pictures for the how-to-play cards, 76 x 60.
export const Die = ({ x, y, size = 28, pips, off }: { x: number; y: number; size?: number; pips: 1 | 2 | 6; off?: boolean }) => {
  const at: [number, number][] = pips === 1 ? [[0.5, 0.5]] : pips === 2 ? [[0.28, 0.28], [0.72, 0.72]] : [0.24, 0.5, 0.76].flatMap((v) => [[0.3, v], [0.7, v]] as [number, number][]);
  return (
    <g transform={`translate(${x} ${y})`}>
      <Toy fill={PAPER} edge={3} round={0} d={box(0, 0, size, size, 8)} />
      {at.map(([a, b]) => <Dot key={`${a}-${b}`} x={a * size} y={b * size} r={pips === 1 ? 4.4 : 2.9} fill={off ? SLATE : INK} />)}
    </g>
  );
};

export const TwoDiceArt = () => (
  <Art box="0 0 76 60">
    <g transform="rotate(8 56 34)" opacity=".5"><Die x={45} y={24} size={25} pips={2} off /></g>
    <g transform="rotate(-7 20 30)"><Die x={4} y={11} size={34} pips={6} /></g>
  </Art>
);

const SNAKE = 'M44 53C66 54 69 43 57 37C45 31 50 18 60 17';
export const SnakeLadderArt = () => (
  <Art box="0 0 76 60">
    <Line w={4.6} color={WOOD_DEEP} d="M13 47H29M17 34H33M21 21H37" />
    <Line w={6} color={WOOD} d="M7 55L22 6M25 55L40 6" />
    <Line w={11} color="var(--snake)" d={SNAKE} />
    <path d={SNAKE} fill="none" stroke="var(--snake-spot)" strokeWidth="4" strokeLinecap="round" strokeDasharray="0.1 9" />
    <path d={circle(60, 14, 10.5, 9)} fill="var(--snake)" />
    <path d={circle(56, 12, 3.6) + circle(65, 12, 3.6)} fill={PAPER} /><Dot x={56.6} y={12.8} r={1.8} /><Dot x={65.6} y={12.8} r={1.8} />
    <Line w={1.8} d="M57 18.6Q61 20.6 65 18.4" />
  </Art>
);

export const ThreePitsArt = () => (
  <Art box="0 0 76 60">
    {[12, 36, 60].map((x) => <path key={x} d={circle(x, 48, 11, 5.5)} fill={PIT} />)}
    <path d="M27 47l3 6l3-6l3 6l3-6l3 6l3-6Q45 55 36 55T27 47Z" fill={PAPER} />
    {[10, 34, 58].map((x) => <Flag key={x} x={x} y={47} fill={RED} h={30} />)}
  </Art>
);

// Frog found it.
export const CaughtArt = () => (
  <Art box="0 0 60 60"><Pit x={30} y={45}><Head seat={1} x={0} y={-16} size={44} mood="sad" /></Pit></Art>
);

export const HomeArt = () => (
  <Art box="0 0 76 60">
    <Toy fill={PAPER} edge={3} d={box(14, 26, 48, 28, 5)} />
    <Toy fill={BLUE} edge={3} round={7} d="M11 26L38 7L65 26Z" />
    <Head seat={0} x={27} y={43} size={24} mood="laugh" /><Head seat={0} x={49} y={43} size={24} mood="laugh" />
  </Art>
);


// The daily board: a calendar page with the five of a die on it.
export const DailyArt = () => (
  <Art box="0 0 60 56">
    <Toy fill={PAPER} edge={4} d={box(9, 8, 42, 40, 9)} />
    <path d="M18 8H42A9 9 0 0 1 51 17V20H9V17A9 9 0 0 1 18 8Z" fill={RED} />
    <Line w={3.6} d="M20 5V12M40 5V12" />
    <Dot x={21} y={28} r={3.2} /><Dot x={39} y={28} r={3.2} /><Dot x={30} y={34} r={3.2} /><Dot x={21} y={40} r={3.2} /><Dot x={39} y={40} r={3.2} />
  </Art>
);

export const Flame = ({ size = 20 }: { size?: number }) => (
  <Art box="0 0 24 24" size={size}>
    <path d="M12.5 1.5C13 6 19.5 9 19.5 15A7.5 7.5 0 0 1 4.5 15C4.5 11.5 6.5 10 7 7.5C8.5 8.5 9.3 9.6 9.5 11C11.5 8.5 12.8 5.5 12.5 1.5Z" fill={RED} />
    <path d="M12.3 12C12.8 14.2 15.5 15 15.5 17.6A3.5 3.5 0 0 1 8.5 17.6C8.5 15.5 11 14.5 12.3 12Z" fill={GOLD} />
  </Art>
);
