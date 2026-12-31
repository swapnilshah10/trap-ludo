// One small picture for every step of the guide, 76 x 60 each.
import { Emblem } from '../../board';
import { HomeArt, SnakeLadderArt, ThreePitsArt, TwoDiceArt } from './icons';
import { Art, BLUE, circle, Dot, GOLD, INK, Inked, Line, PAPER, Pawn, RED, star, TEAL } from './ink';

const Token = ({ x, y, s = 0.7, fill = RED, mouth }: { x: number; y: number; s?: number; fill?: string; mouth?: 'o' | 'grin' }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}><Pawn fill={fill} mouth={mouth} /></g>
);
const Cells = ({ y = 48, fill = PAPER }: { y?: number; fill?: string }) => (
  <Inked fill={fill} w={2} off={1} d={`M2 ${y}H74V${y + 10}H2ZM20 ${y}V${y + 10}M38 ${y}V${y + 10}M56 ${y}V${y + 10}`} />
);
const Six = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <Inked fill={GOLD} w={2.2} d="M3 0H23Q26 0 26 3V23Q26 26 23 26H3Q0 26 0 23V3Q0 0 3 0Z" />
    {[6, 13, 20].map((v) => <g key={v}><Dot x={8} y={v} r={2.4} /><Dot x={18} y={v} r={2.4} /></g>)}
  </g>
);

const SetupArt = () => (
  <Art box="0 0 76 60">
    <Inked fill={RED} d="M3 5H37V39H3Z" />
    <Inked fill={PAPER} w={1.8} off={0} d={circle(20, 22, 13)} />
    <Token x={7.5} y={6} s={0.62} />
    <Cells y={47} fill={RED} />
    <Token x={45} y={11} mouth="grin" />
  </Art>
);
const YardArt = () => (
  <Art box="0 0 76 60">
    <Inked fill={PAPER} w={2.2} d="M3 0H21Q24 0 24 3V21Q24 24 21 24H3Q0 24 0 21V3Q0 0 3 0Z" />
    <Dot x={12} y={12} r={3.4} />
    <g transform="translate(0 32)"><Six x={0} y={0} /></g>
    <Line w={3} d="M32 30H42M38 25L43 30L38 35" />
    <Token x={44} y={11} s={0.8} mouth="grin" />
  </Art>
);
const TrapArt = () => (
  <Art box="0 0 76 60">
    <path d={circle(26, 45, 24, 12)} fill={INK} />
    <Token x={12} y={0} s={0.76} fill={TEAL} />
    <path d="M4 44L9 55L14 45L20 57L26 46L32 57L38 45L43 55L48 44Q46 58 26 58Q6 58 4 44Z" fill={PAPER} stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
    <Line w={2.6} d="M63 54V22" />
    <Inked fill={GOLD} d="M63 23L49 28.5L63 34Z" />
    <Line w={2.4} d="M55 55H71" />
  </Art>
);
const KnockArt = () => (
  <Art box="0 0 76 60">
    <Cells />
    <path d={star(65, 53, 5, 4.6, 2)} fill={GOLD} stroke={INK} strokeWidth="1" />
    <Token x={4} y={12} mouth="grin" />
    <g transform="rotate(38 52 24)"><Token x={38} y={2} s={0.66} fill={BLUE} /></g>
    <Line w={2.6} d="M32 34L38 30M32 40H40M30 28L33 23" />
  </Art>
);
const BonusArt = () => (
  <Art box="0 0 76 60">
    <Six x={25} y={18} />
    <Line w={3.6} d="M14 40C2 18 24 2 42 5C58 7 68 20 64 36M57.5 30.5L64 38L71 31.5" />
  </Art>
);
const ExactArt = () => (
  <Art box="0 0 76 60">
    <Cells fill={RED} />
    <Token x={-3} y={15} s={0.66} />
    <Line w={2.6} d="M24 36Q29 24 34 36M38 36Q43 24 48 36" />
    <Inked fill={GOLD} d="M52 26L64 15L76 26V46H52Z" w={2.2} />
    <path d="M59 46V35Q64 29 69 35V46Z" fill={INK} />
  </Art>
);
const WinArt = () => <span className="win-art"><Emblem seat={0} size={60} mood="laugh" /></span>;

export const GUIDE_ART = {
  goal: <HomeArt />, setup: <SetupArt />, hide: <ThreePitsArt />, turn: <TwoDiceArt />, yard: <YardArt />,
  slides: <SnakeLadderArt />, trap: <TrapArt />, knock: <KnockArt />, bonus: <BonusArt />, exact: <ExactArt />, win: <WinArt />,
};
