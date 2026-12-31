import { useEffect, useState } from 'react';
import { secondsLeft } from '../net/store';

export function useCountdown(deadline: number | null): number | null {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (deadline === null) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [deadline]);
  return secondsLeft(deadline, now);
}
