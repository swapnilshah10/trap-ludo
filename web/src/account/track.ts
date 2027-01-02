// Simple usage events. They are sent in small batches and nothing waits for
// them. A lost event is fine, a broken or slower game is not.
// Google Analytics gets them too, where public/ga.js has set it up.
import { TRACK_NAMES, type TrackEvent } from './api-types';

const BATCH = 20;
const KEEP = 60;
const DELAY = 5000;
const RETRY_DELAY = 15000;
const MAX_FAILS = 3; // in a row, then this visit sends nothing more

let queue: TrackEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let listening = false;
let fails = 0;

const later = (ms: number) => { timer ??= setTimeout(() => { timer = null; flush(); }, ms); };

function flush(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  while (queue.length > 0) void send(queue.splice(0, BATCH));
}

async function send(events: TrackEvent[]): Promise<void> {
  let lost: boolean;
  try {
    const res = await fetch('/api/track', {
      method: 'POST',
      keepalive: true, // survives closing the page
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Trap-Ludo': '1' },
      body: JSON.stringify({ events }),
    });
    lost = res.status >= 500; // asleep or restarting; any other refusal is final
  } catch {
    lost = true;
  }
  if (!lost) { fails = 0; return; }
  if (++fails >= MAX_FAILS) { queue = []; return; }
  queue = [...events, ...queue].slice(0, KEEP);
  later(RETRY_DELAY);
}

const onHide = () => { if (document.visibilityState === 'hidden') flush(); };

export function track(name: TrackEvent['name'], value?: string): void {
  try {
    // A visit is Analytics' own page view already.
    if (name !== 'visit') (window as { gtag?: (...args: unknown[]) => void }).gtag?.('event', name, value ? { detail: String(value).slice(0, 24) } : {});
    if (fails >= MAX_FAILS || queue.length >= KEEP || !TRACK_NAMES.includes(name)) return;
    if (!listening) {
      listening = true;
      document.addEventListener('visibilitychange', onHide);
      window.addEventListener('pagehide', flush);
    }
    queue.push(value ? { name, value: String(value).slice(0, 24) } : { name });
    if (queue.length >= BATCH) flush();
    else later(DELAY);
  } catch {
    // Never the game's problem.
  }
}
