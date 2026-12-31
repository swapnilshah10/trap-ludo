// Six reactions, drawn as die-cut printed stickers.
import type { ReactNode } from 'react';
import type { Reaction } from '../../net/protocol';
import { Art, BLUE, circle, Dot, GOLD, INK, Inked, Line, PAPER, RED, star, TEAL } from './ink';

const DRAWN: Record<Reaction, { label: string; art: ReactNode }> = {
  laugh: {
    label: 'Ha ha',
    art: (
      <>
        <Inked fill={GOLD} w={2} d={star(28, 28, 14, 22, 16.5)} />
        <Line w={2.6} d="M18.5 25Q21.5 20 24.5 25M31.5 25Q34.5 20 37.5 25" />
        <path d="M18 30H38Q37 41 28 41Q19 41 18 30Z" fill={INK} />
        <path d="M22.5 38Q28 33.5 33.5 38Q31 40.6 28 40.6Q25 40.6 22.5 38Z" fill={RED} />
        <path d="M21 30H35V32.6H21Z" fill={PAPER} />
      </>
    ),
  },
  cry: {
    label: 'Boo hoo',
    art: (
      <>
        <Inked fill={TEAL} d="M28 5C34 15 44 21 44 33A16 16 0 0 1 12 33C12 21 22 15 28 5Z" />
        <Line w={2.4} d="M18 25L24 23M38 25L32 23" />
        <path d="M18.5 29H24V44L21 47L18.5 44ZM32 29H37.5V44L35 47L32 44Z" fill={PAPER} stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
        <Line w={2.6} d="M18 29H24.5M31.5 29H38" />
        <path d="M24.8 41Q28 34 31.2 41Z" fill={INK} />
      </>
    ),
  },
  angry: {
    label: 'Grrr',
    art: (
      <>
        <Inked fill={RED} w={2} d={star(28, 28, 9, 23, 15.5)} />
        <Line w={3.2} d="M17.5 20.5L25.5 25M38.5 20.5L30.5 25" />
        <path d={circle(22, 27, 3) + circle(34, 27, 3)} fill={PAPER} />
        <Dot x={22.8} y={27.4} r={1.5} /><Dot x={33.2} y={27.4} r={1.5} />
        <path d="M20 33.5H36V39.5H20Z" fill={PAPER} stroke={INK} strokeWidth="2" strokeLinejoin="round" />
        <Line w={1.6} d="M20 36.5H36M24 33.5V39.5M28 33.5V39.5M32 33.5V39.5" />
      </>
    ),
  },
  wow: {
    label: 'Wow',
    art: (
      <>
        <Inked fill={BLUE} d={circle(28, 30, 16, 18)} />
        <path d={circle(21.5, 25, 5.4, 6.2) + circle(34.5, 25, 5.4, 6.2)} fill={PAPER} stroke={INK} strokeWidth="1.8" />
        <Dot x={21.5} y={25} r={2} /><Dot x={34.5} y={25} r={2} />
        <ellipse cx="28" cy="39" rx="4.6" ry="5.8" fill={INK} />
        <ellipse cx="28" cy="42" rx="2.6" ry="2.2" fill={RED} />
        <Line w={2.4} d="M28 8V3.5M15.5 12L12 8M40.5 12L44 8" />
      </>
    ),
  },
  clap: {
    label: 'Well played',
    art: (
      <>
        <g transform="rotate(24 28 32)">
          <Inked fill={GOLD} d="M27 50H39V30L44 25Q45 20 41 21L37 24V13Q37 10 34.5 10Q32 10 32 13V11Q32 8 29.5 8Q27 8 27 11Z" />
        </g>
        <g transform="rotate(-20 28 32)">
          <Inked fill={RED} d="M29 50H17V30L12 25Q11 20 15 21L19 24V13Q19 10 21.5 10Q24 10 24 13V11Q24 8 26.5 8Q29 8 29 11Z" />
          <Line w={1.8} d="M24 13V25M19 24V28" />
        </g>
        <Line w={2.4} d="M28 8V3M38.5 9L42 5M17.5 9L14 5" />
      </>
    ),
  },
  oops: {
    label: 'Oops',
    art: (
      <>
        <path d={circle(28, 40, 20, 8.5)} fill={INK} />
        <Inked fill={TEAL} d="M20 41L18 23H26L28 32L30 23H38L36 41Q28 45 20 41Z" />
        <Inked fill={GOLD} w={2} d="M16.5 23Q8 23 9 16H20L27 17V23ZM39.5 23Q48 23 47 16H36L29 17V23Z" />
        <Line w={2.4} d="M22 11L20 6M28 10V4.5M34 11L36 6" />
        <Line w={2.2} color={PAPER} d="M12 43Q28 52 44 43" />
      </>
    ),
  },
};

export const reactionLabel = (r: Reaction): string => DRAWN[r].label;

export const StickerArt = ({ reaction, size = 52 }: { reaction: Reaction; size?: number }) => (
  <Art box="0 0 56 56" size={size} className="sticker-art">{DRAWN[reaction].art}</Art>
);
