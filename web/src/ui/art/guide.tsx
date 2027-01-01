// One small picture for every step of the guide, 76 x 60 each.
import { Emblem } from '../../board';
import { Die, HiddenPitArt, HomeArt, OneDieArt, SnakeLadderArt } from './icons';
import { Art, box, GOLD, Head, INK, Line, OUTLINE, PAPER, Pit, RED, SLATE, star, Toy } from './ink';

const Cells = ({ y = 46, fill = PAPER }: { y?: number; fill?: string }) => (
  <>{[2, 21, 40, 59].map((x) => <Toy key={x} fill={fill} edge={2.5} round={0} d={box(x, y, 16, 10, 3.5)} />)}</>
);

const SetupArt = () => (
  <Art box="0 0 76 60">
    <Toy fill={PAPER} edge={3} round={0} d={box(2, 3, 34, 34, 10)} />
    <Head seat={0} x={19} y={21} size={26} />
    <Cells fill={RED} />
    <Head seat={0} x={57} y={26} size={34} mood="laugh" />
  </Art>
);
const YardArt = () => (
  <Art box="0 0 76 60">
    <Die x={2} y={2} size={23} pips={1} /><Die x={2} y={32} size={23} pips={6} />
    <Line w={3.4} color={OUTLINE} d="M31 30H40M36 25L41 30L36 35" />
    <Head seat={0} x={58} y={31} size={34} mood="laugh" />
  </Art>
);
const TrapArt = () => (
  <Art box="0 0 76 60">
    <Pit x={27} y={44}><Head seat={1} x={0} y={-15} size={38} mood="sad" /></Pit>
    <path d={star(62, 20, 5, 9, 4.4)} fill={GOLD} stroke={GOLD} strokeLinejoin="round" />
  </Art>
);
const KnockArt = () => (
  <Art box="0 0 76 60">
    <Cells />
    <path d={star(67, 51, 5, 4.6, 2.2)} fill={GOLD} stroke={GOLD} strokeLinejoin="round" />
    <Head seat={0} x={18} y={29} size={34} mood="laugh" />
    <Head seat={3} x={57} y={18} size={28} mood="sad" turn={28} />
    <Line w={2.8} color={SLATE} d="M36 27L41 23M36 36H43M34 19L36 13" />
  </Art>
);
const BonusArt = () => (
  <Art box="0 0 76 60">
    <Die x={24} y={20} size={28} pips={6} />
    <Line w={4} color={OUTLINE} d="M12 40C4 18 22 4 40 5C58 6 68 20 65 36M58 30.5L65 38L71.5 30" />
  </Art>
);
const ExactArt = () => (
  <Art box="0 0 76 60">
    <Cells fill={RED} />
    <Head seat={0} x={12} y={32} size={26} />
    <Line w={2.8} color={SLATE} d="M26 38Q31 26 36 38M38 38Q43 26 48 38" />
    <Toy fill={PAPER} edge={2} d={box(53, 26, 18, 18, 3)} />
    <Toy fill={GOLD} edge={2} round={5} d="M52 26L62 16L72 26Z" />
    <path d="M58.5 44V37A3.5 3.5 0 0 1 65.5 37V44Z" fill={INK} />
  </Art>
);
const WinArt = () => <span className="win-art"><Emblem seat={0} size={60} mood="laugh" /></span>;

export const GUIDE_ART = {
  goal: <HomeArt />, setup: <SetupArt />, hide: <HiddenPitArt />, turn: <OneDieArt />, yard: <YardArt />,
  slides: <SnakeLadderArt />, trap: <TrapArt />, knock: <KnockArt />, bonus: <BonusArt />, exact: <ExactArt />, win: <WinArt />,
};
