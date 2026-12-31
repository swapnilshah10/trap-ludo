// Six reactions, played by the animals wherever a face says it best.
import type { ReactNode } from 'react';
import { t } from '../../i18n';
import type { Reaction } from '../../net/protocol';
import { Art, circle, Dot, GOLD, Head, Line, PAPER, Pit, RED, SLATE, star, Toy } from './ink';

const TEAR = '#7fc4f5';

const DRAWN: Record<Reaction, { label: string; art: ReactNode }> = {
  laugh: {
    label: t('Ha ha'),
    art: <><Head seat={0} x={28} y={31} size={46} mood="laugh" turn={-8} /><Line w={3.2} color={RED} d="M5 14L10 18M51 12L46 17M28 2V6" /></>,
  },
  cry: {
    label: t('Boo hoo'),
    art: <><path d={circle(28, 50, 22, 5)} fill={TEAR} /><Head seat={3} x={28} y={26} size={46} mood="sad" /><path d="M10 28Q3 38 9 41Q16 40 10 28ZM46 28Q53 38 47 41Q40 40 46 28Z" fill={TEAR} /></>,
  },
  angry: {
    label: t('Grrr'),
    art: (
      <>
        <Toy fill="#66749a" edge={3} d="M16 38A10 10 0 0 1 12 19A13 13 0 0 1 36 13A11.5 11.5 0 0 1 47 32Q46 38 40 38Z" />
        <Line w={3.2} color={PAPER} d="M18 19L25 23M39 19L32 23" /><Dot x={22.5} y={26} r={2.4} fill={PAPER} /><Dot x={34.5} y={26} r={2.4} fill={PAPER} />
        <Line w={2.8} color={PAPER} d="M23 33.5Q28.5 29.5 34 33.5" />
        <Toy fill={GOLD} edge={1.5} d="M30 41L21 49H27L25 55L35 46.5H29L32 41Z" />
      </>
    ),
  },
  wow: {
    label: t('Wow'),
    art: <><Toy fill={GOLD} edge={3} round={5} d={star(28, 27, 9, 23, 16)} /><Line w={6.5} d="M28 15V29" /><Dot x={28} y={38.5} r={3.8} /></>,
  },
  clap: {
    label: t('Well played'),
    art: (
      <>
        {[1, -1].map((m) => (
          <g key={m} transform={`translate(28 33) scale(${m} 1) rotate(16)`}>
            <Toy fill={m === 1 ? 'var(--seat-3)' : RED} edge={3} d="M2-13Q2-19 8-19Q17-19 17-9V5Q17 15 9 15Q1 15 1 6Z" />
            <Line w={6} color={m === 1 ? 'var(--seat-3)' : RED} d="M4-1Q-2-4-3-9" />
          </g>
        ))}
        <Line w={3} color={SLATE} d="M28 9V3M17 11L13 6M39 11L43 6" />
      </>
    ),
  },
  oops: {
    label: t('Oops'),
    art: <g transform="translate(28 40)"><Pit x={0} y={0}><Head seat={2} x={0} y={-15} size={40} mood="sad" /></Pit></g>,
  },
};

export const reactionLabel = (r: Reaction): string => DRAWN[r].label;

export const StickerArt = ({ reaction, size = 52 }: { reaction: Reaction; size?: number }) => (
  <Art box="0 0 56 56" size={size} className="sticker-art">{DRAWN[reaction].art}</Art>
);
