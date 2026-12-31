import { useState } from 'react';
import { letters } from '../share/words';

const DENSEST = 3; // device pixels for each CSS pixel

/** Google makes its pictures in the size that the address asks for. */
export const sharpPicture = (url: string, size: number): string =>
  (/^https:\/\/[\w.-]+\.googleusercontent\.com\//.test(url)
    ? url.replace(/=s\d+(-c)?$/, `=s${size * DENSEST}-c`).replace(/\/s\d+-c\//, `/s${size * DENSEST}-c/`)
    : url);

// The Google picture, or the first letter when there is none or it does not load.
export function Avatar({ name, picture, size }: { name: string; picture: string | null; size: number }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span className="acc-avatar" style={{ width: size, height: size, fontSize: size * 0.56 }} aria-hidden="true">
      {picture && picture !== broken
        ? <img src={sharpPicture(picture, size)} alt="" width={size} height={size} referrerPolicy="no-referrer" onError={() => setBroken(picture)} />
        : letters(name.trim())[0]?.toUpperCase() ?? '?'}
    </span>
  );
}
