import { useEffect, useMemo, useState } from 'react';
import { SignInPrompt, track } from '../account';
import { Board, Emblem } from '../board';
import { t } from '../i18n';
import { PORTAL } from '../itch';
import { useGame } from '../net/game';
import type { GameView, RoomInfo, Seat } from '../net/protocol';
import { installKept } from '../net/storage';
import { adBreak } from '../portal';
import { InstallHint, useInstallHint } from '../pwa/InstallHint';
import { ShareButton } from '../share';
import { Chat, ChatButton, hasChat } from './Chat';
import { Button } from './controls';
import { winsText } from './Lobby';
import { winText, type Cast } from './logic/narrate';
import { funnyLine, nearLines } from './logic/results';

const HOME = 56;

function rankNote(view: GameView, seat: Seat): string {
  const tokens = view.seats.find((s) => s.seat === seat)?.tokens ?? [];
  const home = tokens.filter((x) => x === HOME).length;
  if (home === tokens.length) return home === 1 ? t('Token home') : home === 2 ? t('Both tokens home') : t('All tokens home');
  // Blitz is decided by the way travelled, so that is what we show.
  if (view.options.length === 'blitz') return t('{n} of {total} cells', { n: tokens.reduce((sum, x) => sum + Math.max(0, x), 0), total: HOME * tokens.length });
  if (home === 0) return t('Still on the road');
  return home === 1 ? t('One token home') : t('{n} tokens home', { n: home });
}

const listed = (names: string[]): string =>
  names.length < 2 ? names.join('') : t('{names} and {last}', { names: names.slice(0, -1).join(', '), last: names.at(-1)! });

const nothing = () => undefined;

/** The traps that never went off, on the board as the game ended. */
function HiddenTraps({ view, cast }: { view: GameView; cast: Cast }) {
  if (view.unsprung.length === 0) return null;
  return (
    <section className="hidden-traps" aria-labelledby="hidden-traps">
      <h2 id="hidden-traps">{view.unsprung.length === 1 ? t('The trap that never went off') : t('The traps that never went off')}</h2>
      <div className="hidden-board" style={{ '--rows': view.seats.length } as React.CSSProperties} inert>
        <Board view={view} batch={null} onBatchDone={nothing} me={cast.you} names={cast.names} moving={null} placing={null} reveal={view.unsprung} />
      </div>
      <ul>{nearLines(view.unsprung, cast, view.traps_each).map((line) => <li key={line}>{line}</li>)}</ul>
    </section>
  );
}

let counted = ''; // the finished game that was counted last

export function Results({ room, view, cast, onLeave }: { room: RoomInfo; view: GameView; cast: Cast; onLeave: () => void }) {
  const tally = useGame((s) => s.tally);
  const log = useGame((s) => s.log);
  const gameNo = useGame((s) => s.gameNo);
  const status = useGame((s) => s.status);
  const act = useGame((s) => s.act);
  const batch = useGame((s) => s.batch);
  const batchDone = useGame((s) => s.batchDone);
  const line = useMemo(() => funnyLine(tally, cast), [tally, cast]);
  useState(() => {
    const id = `${room.code}/${gameNo}`;
    if (id !== counted) installKept.finished();
    counted = id;
  });
  const offerInstall = useInstallHint();
  // On a portal an ad may run before the next match.
  const between = (go: () => void) => { if (PORTAL) void adBreak().then(go); else go(); };

  // The board on this screen plays nothing, so nothing else would finish the
  // batches that start the rematch.
  useEffect(() => { if (batch) batchDone(batch.seq); }, [batch, batchDone]);

  const { teams } = view.options;
  const winners = view.winners.length > 0 ? view.winners : view.ranking.slice(0, 1);
  const first = winners.includes(cast.you ?? -1) ? cast.you! : winners[0]!;
  const heads = [first, ...winners.filter((s) => s !== first)];
  const order = teams ? [...heads, ...view.ranking.filter((s) => !winners.includes(s))] : view.ranking;

  const humans = room.players.filter((p) => p.kind === 'human' && p.connected);
  const asked = room.mode === 'local' ? humans.some((p) => p.wants_rematch) : humans.some((p) => p.seat === cast.you && p.wants_rematch);
  const others = humans.filter((p) => p.seat !== cast.you);
  const waitingFor = others.filter((p) => !p.wants_rematch).map((p) => p.name);
  const keen = others.filter((p) => p.wants_rematch).map((p) => p.name);
  const rematchNote =
    room.mode === 'local' ? ''
    : asked ? (waitingFor.length > 0 ? t('Waiting for {names}', { names: listed(waitingFor) }) : t('Starting…'))
    : keen.length === 1 ? t('{name} wants a rematch', { name: keen[0]! })
    : keen.length > 1 ? t('{names} want a rematch', { names: listed(keen) }) : '';

  return (
    <main className="page">
      <div className="label results">
        <div className="results-top">
        <div className={`podium${first === 2 ? ' honey' : ''}${heads.length > 1 ? ' pair' : ''}`} style={{ '--seat': `var(--seat-deep-${first})` } as React.CSSProperties}>
          <div className="podium-heads">{heads.map((s) => <Emblem key={s} seat={s} size={heads.length > 1 ? 112 : 132} mood="laugh" />)}</div>
          <h1>{winText(heads, cast)}</h1>
        </div>
        <HiddenTraps view={view} cast={cast} />
        </div>
        <div className="results-rest">
          <p className="funny">{line}</p>
          <ol className={`ranking${teams ? ' teams' : ''}`} aria-label={t('Final places')}>
            {order.map((seat, i) => {
              const p = room.players.find((x) => x.seat === seat);
              const place = teams ? (winners.includes(seat) ? 1 : 2) : i + 1;
              return (
                <li key={seat}>
                  <b>{place}</b>
                  <Emblem seat={seat} size={36} mood={place === 1 ? 'laugh' : 'sad'} />
                  <span className="seat-name">{p?.name}<small>{rankNote(view, seat)}</small></span>
                  {p && p.wins > 0 && <span className="wins">{winsText(p.wins)}</span>}
                  {room.mode === 'online' && p?.wants_rematch && <span className="stamp">{t('Again!')}</span>}
                </li>
              );
            })}
          </ol>
          <p className="waiting" role="status">{status === 'open' ? rematchNote : t('Lost the connection. Getting you back…')}</p>
          <div className="results-actions">
            <Button fill="gold" className="big" disabled={asked || status !== 'open'} onClick={() => { track('rematch_tap'); between(() => act({ type: 'rematch' })); }}>
              {asked ? t('You are in') : t('Rematch')}
            </Button>
            {!PORTAL && <ShareButton room={room} view={view} you={cast.you} log={log} className="big" />}
            <Button className="big" onClick={() => between(onLeave)}>{t('Leave')}</Button>
            {hasChat(room, cast.you) && <ChatButton />}
          </div>
          {/* One offer at a time. */}
          {!PORTAL && (offerInstall ? <InstallHint /> : <SignInPrompt />)}
        </div>
      </div>
      <Chat room={room} you={cast.you} />
    </main>
  );
}
