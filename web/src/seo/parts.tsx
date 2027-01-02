// Pictures that several pages share.
import type { ReactNode } from 'react';
import type { PageInfo } from './site';

export interface Article { page: PageInfo; h1: string; lead: string; play: { text: string; href: string }; body: ReactNode }

// `lang`: the picture with the words of that language on the board.
export const Board = ({ alt, text, lang }: { alt?: string; text?: string; lang?: 'hi' | 'mr' | 'gu' }) => {
  const file = `/img/trap-ludo-board${lang ? `-${lang}` : ''}`;
  return (
  <figure>
    <img
      src={`${file}.webp`} srcSet={`${file}-640.webp 640w, ${file}.webp 1200w`}
      sizes="(min-width: 600px) 520px, 92vw" width="1200" height="1200" decoding="async"
      alt={alt ?? 'Trap Ludo board with four players: one snake and one ladder on each side, tokens shaped like a fox, a frog, a bear and a bunny'}
    />
    <figcaption>{text ?? 'A game of four. The snakes and ladders are easy to see. The traps are not.'}</figcaption>
  </figure>
  );
};

export const CLIP = { file: '/img/trap-ludo-trap.mp4', poster: '/img/trap-ludo-trapped.webp', seconds: 13 };
export const Clip = () => (
  <figure className="clip">
    <video src={CLIP.file} poster={CLIP.poster} width="720" height="1094" controls muted loop playsInline preload="none" aria-label="Thirteen seconds of a game of four. At the end Bunny steps on the hidden trap of Bear." />
    <figcaption>Real play, 13 seconds: Momo steps on Ziggy’s hidden trap.</figcaption>
  </figure>
);

export const HidePicture = () => (
  <figure className="clip">
    <img src="/img/trap-ludo-hide.webp" width="720" height="1093" loading="lazy" decoding="async" alt="Hiding a trap in Trap Ludo: 16 cells with a plus can be chosen, four on each side of the board" />
    <figcaption>Before the first roll: pick one of the 16 cells with a plus.</figcaption>
  </figure>
);
