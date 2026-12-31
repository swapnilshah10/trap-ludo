import '@fontsource-variable/figtree/wght.css';
import '@fontsource-variable/fredoka/wght.css';
import './styles/tokens.css';
import './styles/app.css';
import { loadLanguage } from './i18n';

// Every text is read when its module is loaded, so the language comes first.
await loadLanguage();
await import('./start');
