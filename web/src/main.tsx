import '@fontsource-variable/figtree/wght.css';
import '@fontsource-variable/bricolage-grotesque/wght.css';
import './styles/indic.css';
import './styles/tokens.css';
import './styles/app.css';
import { loadLanguage } from './i18n';
import { PORTAL } from './itch';
import { startPortal } from './portal';

// A portal may name the player's language.
if (PORTAL) await startPortal();

// Every text is read when its module is loaded, so the language comes first.
await loadLanguage();
await import('./start');
