import { useState, type ReactNode } from 'react';
import { AccountButton } from '../account';
import { Emblem } from '../board';
import { tutorialSeen } from '../tutorial';
import { Hero, Wordmark } from './art/Hero';
import { BotArt, FriendsArt, PassArt } from './art/icons';
import { Button, NameField } from './controls';
import { RoomCode } from './RoomCode';
import { go, type NewMode } from './router';
import { useMyName } from './useMyName';

const MODES: { mode: NewMode; art: ReactNode; title: string; text: string }[] = [
  { mode: 'friends', art: <FriendsArt />, title: 'Play with friends', text: 'Send a link, 2 to 4 players' },
  { mode: 'local', art: <PassArt />, title: 'Pass and play', text: 'One phone, everyone around it' },
  { mode: 'bot', art: <BotArt />, title: 'Play a bot', text: 'It bluffs too' },
];

export function Home({ onLearn }: { onLearn: () => void }) {
  const isNew = !tutorialSeen();
  const [name, setName] = useMyName();
  const [joining, setJoining] = useState(false);
  return (
    <main className="page">
      <div className="label home">
        <div className="home-top">
          <button type="button" className="link" onClick={() => go('/how-to-play')}>How to play</button>
          <AccountButton />
        </div>
        <div className="home-art">
          <Wordmark />
          <Hero />
          <p className="pitch">Ludo with snakes you can see and traps you can’t</p>
        </div>
        <div className="home-play">
          <NameField label="Your name" value={name} placeholder="Type a name" onChange={setName} />
          {isNew && (
            <Button fill="gold" className="mode learn" onClick={onLearn}>
              <Emblem seat={0} size={46} />
              <span><strong>Learn in 1 minute</strong><small>First time here? Start with this</small></span>
            </Button>
          )}
          <nav className={isNew ? 'modes tiles' : 'modes'} aria-label="Choose a game">
            {MODES.map((m, i) => (
              <Button key={m.mode} fill={!isNew && i === 0 ? 'gold' : 'paper'} className="mode" onClick={() => go(`/new/${m.mode}`)}>
                {m.art}
                <span><strong>{m.title}</strong><small>{m.text}</small></span>
              </Button>
            ))}
          </nav>
          <div className="home-foot">
            <button type="button" className="link small" onClick={() => setJoining(true)}>Have a room code?</button>
            <button type="button" className="link small" onClick={() => go('/privacy')}>Privacy</button>
          </div>
        </div>
      </div>
      {joining && <RoomCode name={name} onClose={() => setJoining(false)} />}
    </main>
  );
}
