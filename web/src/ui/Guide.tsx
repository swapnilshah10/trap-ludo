// The complete rules in plain words. docs/RULES.md is the source: change both.
import { useEffect } from 'react';
import { track } from '../account';
import { GUIDE_ART } from './art/guide';
import { BackIcon } from './art/icons';
import { Button, Dialog, IconButton } from './controls';
import { go } from './router';

const STEPS: { art: keyof typeof GUIDE_ART; title: string; text: string }[] = [
  { art: 'goal', title: 'The goal', text: 'Take both your tokens around the board and home before anyone else does.' },
  { art: 'setup', title: 'The start', text: '2 to 4 players have two tokens each. One stands on your start cell. The other waits in your yard.' },
  { art: 'hide', title: 'Hide your trap', text: 'Everyone secretly plants three flags on cells with a plus. One hides a real trap. Two are fakes. Then all flags are shown, but only you know which of yours is real.' },
  { art: 'turn', title: 'Your turn', text: 'Roll two dice. Pick one die, then a token to move by that number. The other die is thrown away. If nothing can move, the turn passes.' },
  { art: 'yard', title: 'Leaving the yard', text: 'A 1 or a 6 takes a token from the yard to your start cell. The token does not move further on that die.' },
  { art: 'slides', title: 'Snakes and ladders', text: 'Stop on a snake’s head and you slide to its tail. Stop at the foot of a ladder and you climb to the top. Passing over them does nothing.' },
  { art: 'trap', title: 'Traps and bluffs', text: 'Stop on a rival’s flag to find out. A real trap sends your token to the yard, and its owner loses their other flags too. A fake does nothing, and the flag is gone. Your own flags never hurt you.' },
  { art: 'knock', title: 'Knock-outs and safe cells', text: 'Stop on a rival’s token and it goes back to its yard. Tokens on start cells and stars are safe from this.' },
  { art: 'bonus', title: 'Bonus rolls', text: 'Roll again after you move with a 6, knock a token out, bring one home, or fall into a trap. You get one bonus at a time, and at most three rolls in a turn.' },
  { art: 'exact', title: 'The way home', text: 'The last coloured cells are yours alone. You need the exact number to get home. A die that is too big does not count for that token.' },
  { art: 'win', title: 'Winning', text: 'When a player has both tokens home, that player wins and the game ends. The others are ranked by how far their tokens got.' },
];

const Guide = () => {
  useEffect(() => track('guide_open'), []);
  return (
    <>
      <p className="summary">
        Roll two dice, use one. Get both tokens home first. You can see every snake, but not which flags hide a trap.
      </p>
      <ol className="guide">
        {STEPS.map((s, i) => (
          <li key={s.title}>
            {GUIDE_ART[s.art]}
            <div>
              <h3><span>{i + 1}</span> {s.title}</h3>
              <p>{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
};

export const GuideDialog = ({ onClose, onLearn }: { onClose: () => void; onLearn?: () => void }) => (
  <Dialog title="How to play" onClose={onClose}>
    {/* Not during a game: the clock would run on. */}
    {onLearn && (
      <div className="guide-actions">
        <Button fill="gold" onClick={onLearn}>Learn in 1 minute</Button>
        <Button onClick={onClose}>Got it</Button>
      </div>
    )}
    <Guide />
    <Button className="wide" onClick={onClose}>Got it</Button>
  </Dialog>
);

export function GuidePage({ onLearn }: { onLearn: () => void }) {
  useEffect(() => {
    const before = document.title;
    document.title = 'How to play Trap Ludo: rules in 11 steps';
    return () => { document.title = before; };
  }, []);
  return (
    <main className="page">
      <div className="label guide-page">
        <header className="page-head">
          <IconButton label="Back to the start" onClick={() => go('/')}><BackIcon /></IconButton>
          <h1>How to play</h1>
        </header>
        <Guide />
        <div className="guide-actions">
          <Button fill="gold" onClick={onLearn}>Learn in 1 minute</Button>
          <Button onClick={() => go('/new/bot')}>Play a bot</Button>
        </div>
      </div>
    </main>
  );
}
