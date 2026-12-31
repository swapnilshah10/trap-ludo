// The one card of the lesson: everything that earns another roll.
import type { ReactNode } from 'react';
import { Art, circle, Dot, GOLD, Inked, Line, PAPER, Pawn, RED, TEAL } from '../ui/art/ink';

const Six = () => (
  <Art box="0 0 44 44">
    <Inked fill={PAPER} d="M10 5H34Q39 5 39 10V34Q39 39 34 39H10Q5 39 5 34V10Q5 5 10 5Z" />
    {[14, 30].flatMap((x) => [13, 22, 31].map((y) => <Dot key={`${x}${y}`} x={x} y={y} r={3.2} fill={RED} />))}
  </Art>
);
const Knock = () => (
  <Art box="0 0 44 44">
    <g transform="translate(-3 3) scale(.74)"><Pawn fill={RED} mouth="grin" look={1.5} /></g>
    <g transform="translate(26 -2) rotate(28) scale(.66)"><Pawn fill={TEAL} /></g>
  </Art>
);
const House = () => (
  <Art box="0 0 44 44">
    <Inked fill={GOLD} d="M8 20V39H36V20" />
    <Inked fill={RED} d="M3 21L22 5L41 21Z" />
    <Inked fill={PAPER} w={2} off={0} d="M17 39V28H27V39Z" />
  </Art>
);
const Pit = () => (
  <Art box="0 0 44 44">
    <Dot x={22} y={25} r={18} />
    <path d="M4 25L10 31L15 23L22 31L29 23L34 31L40 25L37 14L31 20L26 12L22 19L17 12L13 20L7 14Z" fill={PAPER} />
    <Line d={circle(22, 25, 18)} />
  </Art>
);

const REASONS: [ReactNode, string][] = [
  [<Six />, 'You play a 6'],
  [<Knock />, 'You knock out a rival'],
  [<House />, 'You bring a token home'],
  [<Pit />, 'You fall in a trap'],
];

export const BonusCard = () => (
  <section className="tut-card" aria-label="Bonus rolls">
    <h2>Roll again when…</h2>
    <ul>{REASONS.map(([art, text]) => <li key={text}>{art}<span>{text}</span></li>)}</ul>
    <p>Never more than 3 rolls in one turn.</p>
  </section>
);
