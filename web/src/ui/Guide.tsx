// The complete rules in plain words. docs/RULES.md is the source: change both.
import { useEffect } from 'react';
import { track } from '../account';
import { TrapIcon } from '../board';
import { language, t } from '../i18n';
import { OFFLINE } from '../itch';
import { PageLinks } from '../seo/More';
import { GUIDE } from '../seo/site';
import { GUIDE_ART } from './art/guide';
import { BackIcon } from './art/icons';
import { Button, Dialog, IconButton } from './controls';
import { CLASSIC, optionList, TRAP_KINDS } from './logic/options';
import { go } from './router';

const STEPS: { art: keyof typeof GUIDE_ART; title: string; text: string }[] = [
  { art: 'goal', title: t('The goal'), text: t('Take all your tokens around the board and home before anyone else does.') },
  { art: 'setup', title: t('The start'), text: t('2 to 4 players have 1 to 4 tokens each: usually 2, or 3 against bots. One stands on your start cell. The others wait in your yard.') },
  { art: 'hide', title: t('Hide your trap'), text: t('Everyone secretly hides one trap on a cell with a plus, or 2 traps if you play with 1 token each. After that nobody can see it, not even you, until somebody steps on it or the game ends.') },
  { art: 'turn', title: t('Your turn'), text: t('Tap Roll, or turn on Auto roll. Then move one token by that number. You have 30 seconds, in Blitz 8. If there is no choice, it moves by itself. If nothing can move, the turn passes.') },
  { art: 'yard', title: t('Leaving the yard'), text: t('A 1 or a 6 takes a token from the yard to your start cell. The token does not move further on that die.') },
  { art: 'slides', title: t('Snakes and ladders'), text: t('Stop on a snake’s head and you slide to its tail. Stop at the foot of a ladder and you climb to the top. Passing over them does nothing.') },
  { art: 'trap', title: t('Traps'), text: t('Stop on a rival’s hidden trap and your token goes back to the yard. The trap is then used up. Your own trap never hurts you.') },
  { art: 'knock', title: t('Knock-outs and safe cells'), text: t('Stop on a rival’s token and it goes back to its yard. Tokens on start cells and stars are safe from this.') },
  { art: 'bonus', title: t('Bonus rolls'), text: t('Roll again after you move with a 6, knock a token out, bring one home, or fall into a trap. You get one bonus at a time, and at most three rolls in a turn.') },
  { art: 'exact', title: t('The way home'), text: t('The last coloured cells are yours alone. You need the exact number to get home. A die that is too big does not count for that token.') },
  { art: 'win', title: t('Winning'), text: t('The first player with all tokens home wins. With 3 or 4 players, the others play on for the next places.') },
];

const Guide = () => {
  useEffect(() => track('guide_open'), []);
  return (
    <>
      <p className="summary">
        {t('Get your tokens home first. You can see every snake, but not a single trap.')}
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
      <h2 className="guide-more">{t('Game options')}</h2>
      <p>{t('A classic game needs none of these. You choose them when you set up a game.')}</p>
      <dl className="guide-options">
        {optionList(CLASSIC).map((o) => <div key={o.key}><dt>{o.name}</dt><dd>{o.about}</dd></div>)}
      </dl>
      <h3>{t('The four mixed traps')}</h3>
      <dl className="guide-options kinds-list">
        {TRAP_KINDS.map((k) => <div key={k.kind}><TrapIcon kind={k.kind} size={34} /><dt>{k.name}</dt><dd>{k.about}</dd></div>)}
      </dl>
    </>
  );
};

export const GuideDialog = ({ onClose, onLearn }: { onClose: () => void; onLearn?: () => void }) => (
  <Dialog title={t('How to play')} onClose={onClose}>
    {/* Not during a game: the clock would run on. */}
    {onLearn && (
      <div className="guide-actions">
        <Button fill="gold" onClick={onLearn}>{t('Learn in 1 minute')}</Button>
        <Button onClick={onClose}>{t('Got it')}</Button>
      </div>
    )}
    <Guide />
    <Button className="wide" onClick={onClose}>{t('Got it')}</Button>
  </Dialog>
);

export function GuidePage({ onLearn }: { onLearn: () => void }) {
  return (
    <main className="page with-more">
      <div className="label guide-page">
        <header className="page-head">
          <IconButton label={t('Back to the start')} onClick={() => go('/')}><BackIcon /></IconButton>
          <h1>{t('How to play')}</h1>
        </header>
        <Guide />
        <div className="guide-actions">
          <Button fill="gold" onClick={onLearn}>{t('Learn in 1 minute')}</Button>
          <Button onClick={() => go('/new/bot')}>{t('Play a bot')}</Button>
        </div>
      </div>
      {!OFFLINE && language() === 'en' && <div className="more"><PageLinks not={GUIDE} /></div>}
    </main>
  );
}
