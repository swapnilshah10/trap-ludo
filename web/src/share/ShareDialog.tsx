import './share.css';
import { useEffect, useState } from 'react';
import { track } from '../account/track';
import { t } from '../i18n';
import { Button, Dialog } from '../ui/controls';
import { type Card, drawCard } from './draw';

interface Props { cards: (() => Card)[]; text: (card: Card) => string; url: string; onClose: () => void }
interface Made { at: number; card: Card; file: File; src: string }
type Said = 'saved' | 'copied' | 'not-copied' | 'not-shared' | null;

const canShare = (file: File): boolean => {
  try { return typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [file] }); } catch { return false; }
};

export function ShareDialog({ cards, text, url, onClose }: Props) {
  const [at, setAt] = useState(0);
  const [made, setMade] = useState<Made | null>(null); // the last picture stays until the next one is done
  const [failed, setFailed] = useState(false);
  const [said, setSaid] = useState<Said>(null);

  // The picture is ready before the button is: the share sheet opens only right after a tap.
  useEffect(() => {
    let stale = false;
    setFailed(false);
    const make = async () => {
      await new Promise((done) => { setTimeout(done, 30); }); // the dialog appears first
      const card = cards[at]!();
      const file = await drawCard(card);
      if (!stale) setMade({ at, card, file, src: URL.createObjectURL(file) });
    };
    make().catch(() => { if (!stale) setFailed(true); });
    return () => { stale = true; };
  }, [at, cards]);
  useEffect(() => () => { if (made) URL.revokeObjectURL(made.src); }, [made]);

  const ready = made?.at === at && !failed ? made : null;
  const message = made ? text(made.card) : '';
  const save = () => {
    if (!ready) return;
    const a = document.createElement('a');
    a.href = ready.src;
    a.download = ready.file.name;
    a.click();
    track('share_card', 'save');
    setSaid('saved');
  };
  const copy = async () => {
    track('share_card', 'copy');
    try { await navigator.clipboard.writeText(`${message} ${url}`.trim()); setSaid('copied'); } catch { setSaid('not-copied'); }
  };
  const share = async () => {
    if (!ready) return;
    track('share_card', 'share');
    try {
      // Many apps drop a separate link when there is a picture, so it is part of the text.
      await navigator.share({ files: [ready.file], text: `${message} ${url}` });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setSaid('not-shared');
    }
  };

  const sheet = made !== null && canShare(made.file);
  return (
    <Dialog title={t('Share the moment')} onClose={onClose} className="share-dialog">
      <div className="share-body">
        <div className="share-picture" aria-busy={!ready && !failed}>
          {failed ? <p role="alert">{t('This browser could not draw the picture. You can still send the link.')}</p>
            : made ? <img src={made.src} alt={`${made.card.words.title}. ${made.card.words.line}`} />
            : <p className="share-wait" role="status">{t('Drawing your picture…')}</p>}
        </div>
        <div className="share-side">
          {cards.length > 1 && !failed && (
            <button type="button" className="link" disabled={!ready} onClick={() => { setSaid(null); setAt((at + 1) % cards.length); }}>{t('Show another moment')}</button>
          )}
          {!failed && <Button fill="gold" className="wide big" disabled={!ready} onClick={sheet ? share : save}>{sheet ? t('Send picture') : t('Save picture')}</Button>}
          <div className={sheet ? 'share-pair' : ''}>
            {sheet && <Button disabled={!ready} onClick={save}>{t('Save picture')}</Button>}
            <Button className="wide" onClick={() => void copy()}>{t('Copy link')}</Button>
          </div>
          <p className="share-said" role="status">
            {said === 'saved' && t('Look for the picture in your downloads.')}
            {said === 'copied' && t('Copied. Paste it anywhere.')}
            {said === 'not-shared' && t('That did not open. Save the picture instead.')}
            {said === 'not-copied' && <>{t('Copy this link:')} <b>{url}</b></>}
          </p>
        </div>
      </div>
    </Dialog>
  );
}
