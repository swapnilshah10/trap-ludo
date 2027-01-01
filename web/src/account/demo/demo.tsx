// Development page for the account screens: vite --port 5194, then
// /src/account/demo/demo.html?page=me&guest&asleep (see FLAGS).
import '@fontsource-variable/figtree/wght.css';
import '@fontsource-variable/bricolage-grotesque/wght.css';
import '../../styles/tokens.css';
import '../../styles/app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AccountButton, DailyPage, MePage, PrivacyPage, SignInPrompt } from '../index';
import { boardNumber } from '../daily';
import { FLAGS, installFakes } from './fakeServer';

if (new URLSearchParams(location.search).has('blocked')) {
  const policy = document.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = "script-src 'self' 'unsafe-inline'";
  document.head.append(policy);
}
document.documentElement.dataset.theme = new URLSearchParams(location.search).get('theme') ?? 'light';
installFakes();

const back = () => { location.search = ''; };
const finished = new URLSearchParams(location.search).has('finished') ? { number: boardNumber() + 40, rolls: 23 } : null;
const PAGES: Record<string, React.ReactNode> = {
  me: <MePage onBack={back} onPlay={back} />,
  daily: <DailyPage onBack={back} onPlay={back} finished={finished} />,
  privacy: <PrivacyPage onBack={back} />,
  button: (
    <main className="page"><div className="label home">
      <div className="home-top"><button type="button" className="link">How to play</button><AccountButton /></div>
      <p>The rest of the home screen</p>
    </div></main>
  ),
  prompt: <main className="page"><div className="label results"><div className="results-rest"><p className="funny">The results are above.</p><SignInPrompt /></div></div></main>,
};
const Index = () => (
  <main className="page"><div className="label acc-page">
    <h1>Account demo</h1>
    {Object.keys(PAGES).map((p) => (
      <section key={p}><h2>{p}</h2><ul>
        {['', ...FLAGS.flatMap(([f]) => [f, `guest&${f}`])].map((q) => <li key={q}><a href={`?page=${p}&${q}`}>{q || 'signed in'}</a></li>)}
      </ul></section>
    ))}
    <ul>{FLAGS.map(([f, what]) => <li key={f}><b>{f}</b>: {what}</li>)}</ul>
  </div></main>
);

const page = new URLSearchParams(location.search).get('page') ?? '';
createRoot(document.getElementById('root')!).render(<StrictMode>{PAGES[page] ?? <Index />}</StrictMode>);
