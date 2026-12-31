import { useEffect, useMemo } from 'react';
import { SignInPrompt, track } from '../account';
import { Emblem } from '../board';
import { useGame } from '../net/game';
import type { GameView, RoomInfo } from '../net/protocol';
import { Chat, ChatButton, hasChat } from './Chat';
import { Button } from './controls';
import { winsText } from './Lobby';
import { nameOf, type Cast } from './logic/narrate';
import { funnyLine } from './logic/results';

const HOME = 56;

function rankNote(view: GameView, seat: number): string {
  const home = view.seats.find((s) => s.seat === seat)?.tokens.filter((t) => t === HOME).length ?? 0;
  return home === 2 ? 'Both tokens home' : home === 1 ? 'One token home' : 'Still on the road';
}

export function Results({ room, view, cast, onLeave }: { room: RoomInfo; view: GameView; cast: Cast; onLeave: () => void }) {
  const tally = useGame((s) => s.tally);
  const status = useGame((s) => s.status);
  const act = useGame((s) => s.act);
  const batch = useGame((s) => s.batch);
  const batchDone = useGame((s) => s.batchDone);
  const line = useMemo(() => funnyLine(tally, cast), [tally, cast]);

  // No board is on this screen, so nothing else would finish the batches that
  // start the rematch.
  useEffect(() => { if (batch) batchDone(batch.seq); }, [batch, batchDone]);

  const winner = view.ranking[0]!;
  const humans = room.players.filter((p) => p.kind === 'human' && p.connected);
  const asked = room.mode === 'local' ? humans.some((p) => p.wants_rematch) : humans.some((p) => p.seat === cast.you && p.wants_rematch);
  const others = humans.filter((p) => p.seat !== cast.you);
  const waitingFor = others.filter((p) => !p.wants_rematch).map((p) => p.name);
  const keen = others.filter((p) => p.wants_rematch).map((p) => p.name);
  const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
  const rematchNote =
    room.mode === 'local' ? ''
    : asked ? (waitingFor.length > 0 ? `Waiting for ${list(waitingFor)}` : 'Starting…')
    : keen.length > 0 ? `${list(keen)} ${keen.length === 1 ? 'wants' : 'want'} a rematch` : '';

  return (
    <main className="page">
      <div className="label results">
        <div className={`podium${winner === 2 ? ' honey' : ''}`} style={{ '--seat': `var(--seat-deep-${winner})` } as React.CSSProperties}>
          <Emblem seat={winner} size={132} mood="laugh" />
          <h1>{winner === cast.you ? 'You win!' : `${nameOf(cast, winner)} wins!`}</h1>
        </div>
        <div className="results-rest">
          <p className="funny">{line}</p>
          <ol className="ranking" aria-label="Final places">
            {view.ranking.map((seat, i) => {
              const p = room.players.find((x) => x.seat === seat);
              return (
                <li key={seat}>
                  <b>{i + 1}</b>
                  <Emblem seat={seat} size={36} mood={i === 0 ? 'laugh' : 'sad'} />
                  <span className="seat-name">{p?.name}<small>{rankNote(view, seat)}</small></span>
                  {p && p.wins > 0 && <span className="wins">{winsText(p.wins)}</span>}
                  {room.mode === 'online' && p?.wants_rematch && <span className="stamp">Again!</span>}
                </li>
              );
            })}
          </ol>
          <p className="waiting" role="status">{status === 'open' ? rematchNote : 'Lost the line. Getting you back…'}</p>
          <div className="results-actions">
            <Button fill="gold" className="big" disabled={asked || status !== 'open'} onClick={() => { track('rematch_tap'); act({ type: 'rematch' }); }}>
              {asked ? 'You are in' : 'Rematch'}
            </Button>
            <Button className="big" onClick={onLeave}>Leave</Button>
            {hasChat(room, cast.you) && <ChatButton />}
          </div>
          <SignInPrompt />
        </div>
      </div>
      <Chat room={room} you={cast.you} />
    </main>
  );
}
