// Development page for the lesson: npx vite --port 5193, then /src/tutorial/demo/demo.html
import '@fontsource-variable/figtree';
import '@fontsource-variable/bricolage-grotesque/wght.css';
import '../../styles/tokens.css';
import '../../styles/app.css';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { loadLanguage } from '../../i18n';

await loadLanguage(); // before the lesson is imported: its words are made on import
const { Tutorial, tutorialSeen } = await import('../index');

function Demo() {
  const [end, setEnd] = useState('');
  if (end === '') return <Tutorial onFinish={() => setEnd('finished')} onSkip={() => setEnd('skipped')} />;
  return (
    <main className="page">
      <p id="end">{end}, seen: {String(tutorialSeen())}</p>
      <button type="button" className="btn" onClick={() => setEnd('')}>Again</button>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Demo /></StrictMode>);
