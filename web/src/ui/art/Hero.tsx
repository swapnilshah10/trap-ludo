// The picture on the lid: a token stares at the snake it can see and walks
// into the trap it cannot.
import { Art, BLUE, circle, Dot, GOLD, INK, Inked, Line, PAPER, Pawn, RED, star, TEAL } from './ink';

const RAYS = Array.from({ length: 28 }, (_, i) => {
  const at = (k: number) => {
    const a = (Math.PI * 2 * (i + k)) / 28;
    return `${(196 + 330 * Math.cos(a)).toFixed(1)} ${(112 + 330 * Math.sin(a)).toFixed(1)}`;
  };
  return `M196 112L${at(0)}L${at(0.5)}Z`;
}).join('');

const COIL_LOW = 'M222 186H322';
const COIL_TOP = 'M238 167H306';
const NECK = 'M298 164C312 134 268 128 268 92';
const TAIL = 'M326 184C350 182 352 164 342 154';

const Body = ({ d, w = 21 }: { d: string; w?: number }) => (
  <g fill="none" strokeLinecap="round">
    <path d={d} stroke={INK} strokeWidth={w + 5} />
    <path d={d} stroke={TEAL} strokeWidth={w} />
    <path d={d} stroke={GOLD} strokeWidth={w * 0.42} strokeDasharray="1 15" strokeDashoffset="-7" />
    <path d={d} stroke={RED} strokeWidth={w * 0.17} strokeDasharray="1 15" strokeDashoffset="-7" />
  </g>
);

export const Hero = () => (
  <Art box="0 0 360 226" className="hero" label="A token watches a cobra and does not see the trap at its feet">
    <clipPath id="hero-panel"><rect x="1.5" y="1.5" width="357" height="223" /></clipPath>
    <g clipPath="url(#hero-panel)">
      <rect width="360" height="226" fill={GOLD} />
      <path d={RAYS} fill={PAPER} />
      <Inked d={circle(206, 108, 88)} fill={RED} off={3} w={2.8} />

      <rect y="188" width="360" height="40" fill={PAPER} />
      <Line w={2.8} d="M0 188H360M45 188V226M90 188V226M135 188V226M225 188V226M270 188V226M315 188V226" />
      <path d={star(22, 207, 8, 12, 5)} fill={TEAL} />
      <path d={star(337, 207, 8, 12, 5)} fill={BLUE} />

      {/* The trap, with somebody at home. */}
      <path d="M139 188H221V226H139Z" fill={INK} />
      <path d={circle(168, 207, 5.4, 6.4) + circle(185, 207, 5.4, 6.4)} fill={PAPER} />
      <Dot x={166} y={204} r={2.5} /><Dot x={183} y={204} r={2.5} />
      <path d="M160 226L165 218L170 226L175 218L180 226L185 218L190 226L195 218L200 226Z" fill={PAPER} />
      <Line w={7} d="M131 187L229 191M150 194L208 183" />
      <Line w={2.6} color={GOLD} d="M133 187L227 191M152 193.6L206 183.4" />

      {/* The snake. */}
      <Body d={TAIL} w={10} />
      <Body d={COIL_LOW} />
      <Body d={COIL_TOP} w={19} />
      <Body d={NECK} w={18} />
      <Inked fill={TEAL} w={2.8} d="M268 28C240 28 226 56 233 86C237 104 253 113 268 120C283 113 299 104 303 86C310 56 296 28 268 28Z" />
      <path fill={GOLD} stroke={INK} strokeWidth="2" d="M268 76C259 76 254 82 256 92C258 102 263 109 268 116C273 109 278 102 280 92C282 82 277 76 268 76Z" />
      <Line w={2} d="M257 88H279M259 97H277M263 106H273" />
      <Line w={2.4} color={GOLD} d="M240 60C237 72 239 86 245 95M296 60C299 72 297 86 291 95" />
      <path d={circle(257, 50, 8, 9) + circle(279, 50, 8, 9)} fill={PAPER} stroke={INK} strokeWidth="2.2" />
      <Dot x={253} y={53} r={3.8} /><Dot x={275} y={53} r={3.8} />
      <Line w={3.4} d="M246 38L262 43M290 38L274 43" />
      <path d="M254 64Q268 74 282 64Q279 78 268 78Q257 78 254 64Z" fill={INK} />
      <path d="M259 67L261.5 73L264 69ZM272 69L274.5 73L277 67Z" fill={PAPER} />
      <path d="M264 75C262 84 254 84 250 92L243 93L250 97L252 104L256 95C260 88 270 88 271 75Z" fill={RED} stroke={INK} strokeWidth="2" strokeLinejoin="round" />

      {/* The token, mid-step. */}
      <Line w={5} d="M92 178L82 187H74M116 176L134 178L139 184" />
      <g transform="translate(66 74) scale(2.1)"><Pawn fill={BLUE} look={1.6} w={1.4} /></g>
      <Line w={3} d="M62 92L50 86M60 108L46 108M64 76L56 64" />

      {/* Flag of the trap's owner. */}
      <Line w={3.4} d="M214 188V146" />
      <Inked fill={GOLD} d="M214 147L190 155L214 163Z" />
    </g>
    <rect x="1.5" y="1.5" width="357" height="223" fill="none" stroke={INK} strokeWidth="3" />
  </Art>
);

// Two printings that do not quite meet.
export const Wordmark = () => (
  <h1 className="wordmark">
    <svg viewBox="0 0 360 74" role="img" aria-label="Trap Ludo">
      <g fontFamily="var(--font-display)" fontSize="76" textAnchor="middle">
        <text x="183.5" y="62.5" fill={RED} textLength="346" lengthAdjust="spacingAndGlyphs">Trap Ludo</text>
        <text x="180" y="60" fill="none" stroke={INK} strokeWidth="2.2" textLength="346" lengthAdjust="spacingAndGlyphs">Trap Ludo</text>
      </g>
    </svg>
  </h1>
);
