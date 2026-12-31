import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { useGame } from '../net/game';
import { REACTIONS } from '../net/protocol';
import { FaceIcon } from './art/icons';
import { reactionLabel, StickerArt } from './art/stickers';
import { IconButton } from './controls';

const PAUSE_MS = 1100; // the server takes one sticker a second

export function Reactions() {
  const [open, setOpen] = useState(false);
  const [resting, setResting] = useState(false);
  const act = useGame((s) => s.act);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      box.current?.querySelector('button')?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  useEffect(() => {
    if (!resting) return;
    const timer = setTimeout(() => setResting(false), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [resting]);

  return (
    <div className="reactions" ref={box}>
      <IconButton label={t('Send a sticker')} aria-expanded={open} disabled={resting} onClick={() => setOpen(!open)}><FaceIcon size={28} /></IconButton>
      {open && (
        <div className="sticker-sheet" role="group" aria-label={t('Stickers')}>
          {REACTIONS.map((r) => (
            <button key={r} type="button" aria-label={reactionLabel(r)} onClick={() => { act({ type: 'react', reaction: r }); setOpen(false); setResting(true); }}>
              <StickerArt reaction={r} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
