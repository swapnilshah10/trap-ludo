import { language } from '../i18n';

// Google Identity Services, loaded only when the player opens the sign-in dialog.
// https://developers.google.com/identity/gsi/web/reference/js-reference
const SRC = 'https://accounts.google.com/gsi/client';
const LOAD_TIME = 10000;

interface GoogleId {
  initialize(config: { client_id: string; callback: (r: { credential: string }) => void; ux_mode: 'popup' }): void;
  renderButton(parent: HTMLElement, options: Record<string, unknown>): void;
}
declare global {
  interface Window { google?: { accounts?: { id?: GoogleId } } }
}

let pending: Promise<GoogleId> | null = null;

// Rejects when the script is blocked, too slow, or not what we expect. A later call tries again.
function load(): Promise<GoogleId> {
  const ready = window.google?.accounts?.id;
  if (ready) return Promise.resolve(ready);
  pending ??= new Promise<GoogleId>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      clearTimeout(timer);
      pending = null;
      script.remove();
      reject(new Error('Google sign-in did not load'));
    };
    const timer = setTimeout(fail, LOAD_TIME);
    script.src = SRC;
    script.async = true;
    script.onerror = fail;
    script.onload = () => {
      const id = window.google?.accounts?.id;
      if (!id) return fail();
      clearTimeout(timer);
      pending = null;
      resolve(id);
    };
    document.head.append(script);
  });
  return pending;
}

let startedFor: string | null = null;
let onCredential: (credential: string) => void = () => undefined;

export interface ButtonHooks { onCredential: (credential: string) => void; onClick: () => void }

// Draws the official button into `box`. Google allows one initialize per page.
export async function showGoogleButton(clientId: string, box: HTMLElement, hooks: ButtonHooks): Promise<void> {
  const id = await load();
  if (!box.isConnected) return; // the dialog was closed meanwhile
  onCredential = hooks.onCredential;
  if (startedFor !== clientId) {
    id.initialize({ client_id: clientId, ux_mode: 'popup', callback: (r) => onCredential(r.credential) });
    startedFor = clientId;
  }
  box.replaceChildren();
  id.renderButton(box, {
    type: 'standard', theme: document.documentElement.dataset.theme === 'dark' ? 'filled_black' : 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', logo_alignment: 'left',
    locale: language(), width: Math.min(400, Math.max(200, Math.floor(box.clientWidth))), click_listener: hooks.onClick,
  });
}
