// Development page for the share pictures: /src/share/demo/demo.html shows them
// all; ?game=trap shows the button of one game. &theme=dark for the dark theme.
import '@fontsource-variable/figtree/wght.css';
import '@fontsource-variable/bricolage-grotesque/wght.css';
import '../../styles/tokens.css';
import '../../styles/app.css';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { type Card, dailyCard, drawCard, gameCard } from '../draw';
import { gameOf, momentsOf } from '../moment';
import { DailyShareButton, ShareButton } from '../index';
import { type Ending, ENDINGS } from './games';

const LINK = 'ludo.silentkillerop.me';
const RUN = { number: 12, rolls: 23, streak: 5, better_than: 75 };
const cardOf = ({ room, view, you, log }: Ending): Card => {
  const game = gameOf(room, view, you, log);
  return gameCard(momentsOf(game)[0]!, game, Object.fromEntries(room.players.map((p) => [p.seat, p.name])), LINK);
};

function Picture({ name, card }: { name: string; card: Card }) {
  const [src, setSrc] = useState('');
  useEffect(() => { void drawCard(card).then((file) => setSrc(URL.createObjectURL(file))); }, [card]);
  return src ? <img src={src} id={name} alt={name} style={{ width: 360, height: 450 }} /> : <i className="waiting" />;
}

const query = new URLSearchParams(location.search);
document.documentElement.dataset.theme = query.get('theme') ?? 'light';
const game = query.get('game');
createRoot(document.getElementById('root')!).render(
  game === null ? (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
      {Object.entries(ENDINGS).map(([name, e]) => <Picture key={name} name={name} card={cardOf(e)} />)}
      <Picture name="daily" card={dailyCard(RUN, LINK)} />
      <Picture name="daily-first" card={dailyCard({ number: 1, rolls: 108, streak: 1, better_than: null }, LINK)} />
    </div>
  ) : <main className="page"><div className="label">{game === 'daily' ? <DailyShareButton run={RUN} /> : <ShareButton {...ENDINGS[game]!} />}</div></main>,
);
