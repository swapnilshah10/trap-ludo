// The two clocks of blitz: the game clock that everyone sees, and a thin line
// that says when your own turn is about to end.
import { t } from '../i18n';
import { useGame } from '../net/game';
import { ClockIcon } from './art/icons';
import { useCountdown } from './useCountdown';

const URGENT = 10; // seconds
const HURRY = 5;

export function BlitzClock() {
  const seconds = useCountdown(useGame((s) => s.gameEnds));
  if (seconds === null) return null;
  const text = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return (
    <span className={`clock game${seconds <= URGENT ? ' late' : ''}`} role="timer" aria-label={t('{time} left in the game', { time: text })}>
      <ClockIcon size={20} />{text}
    </span>
  );
}

export function TurnClock() {
  const seconds = useCountdown(useGame((s) => s.deadline));
  if (seconds === null || seconds > HURRY) return null;
  return (
    <span className="turn-clock" role="timer" aria-label={t('{n} seconds left', { n: seconds })}>
      <i style={{ transform: `scaleX(${seconds / HURRY})` }} />
    </span>
  );
}
