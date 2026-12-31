import { useState } from 'react';

// The Google picture, or the first letter when there is none or it does not load.
export function Avatar({ name, picture, size }: { name: string; picture: string | null; size: number }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span className="acc-avatar" style={{ width: size, height: size, fontSize: size * 0.56 }} aria-hidden="true">
      {picture && picture !== broken
        ? <img src={picture} alt="" width={size} height={size} referrerPolicy="no-referrer" onError={() => setBroken(picture)} />
        : [...name.trim()][0]?.toUpperCase() ?? '?'}
    </span>
  );
}
