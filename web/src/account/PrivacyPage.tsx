import './account.css';
import { BackIcon } from '../ui/art/icons';
import { IconButton } from '../ui/controls';
import { go } from '../ui/router';

export function PrivacyPage({ onBack }: { onBack: () => void }) {
  return (
    <main className="page">
      <article className="label acc-page acc-privacy-page">
        <header className="page-head">
          <IconButton label="Back" onClick={onBack}><BackIcon /></IconButton>
          <h1>Privacy</h1>
        </header>
        <p className="summary">You can play everything without an account. There are no ads, and we do not sell your data.</p>

        <h2>Stored for everyone</h2>
        <ul>
          <li><b>A random browser id</b>, kept in a cookie. It links your games to this browser.</li>
          <li><b>The games you play</b>, with the names used in them and all moves of each game.</li>
          <li><b>Simple usage events</b>, such as “tutorial finished”, with the kind of device: phone, tablet or desktop. They are removed after 180 days.</li>
        </ul>

        <h2>Stored when you sign in</h2>
        <ul>
          <li><b>Your Google account id</b>, so we know you next time.</li>
          <li><b>Your email.</b> We never show it to anyone.</li>
          <li><b>Your name and picture.</b> You can change the name.</li>
          <li><b>A sign-in cookie</b> keeps you signed in on this browser.</li>
        </ul>

        <h2>Not stored</h2>
        <ul>
          <li>your IP address in the game’s database</li>
          <li>chat messages</li>
          <li>your location</li>
          <li>your contacts</li>
        </ul>

        <h2>Kept only on your device</h2>
        <p>Your browser remembers the name you typed, your settings, which tips you have seen, and the keys to your last rooms.</p>

        <h2>Other companies</h2>
        <ul>
          <li><b>Cloudflare.</b> This site runs behind it, so it processes all traffic between you and the game.</li>
          <li><b>Google.</b> Your browser contacts Google only when you open the sign-in window, and later to load your profile picture.</li>
        </ul>

        <h2>Delete everything</h2>
        <p><b>With an account:</b> press “Delete my account” on <a href="/me" onClick={(e) => { e.preventDefault(); go('/me'); }}>My stats</a>. Your account, stats and sign-ins are deleted. Finished games stay, but your name in them becomes “Player” and nothing links them to you.</p>
        <p><b>As a guest:</b> clear this site’s data in your browser. That unlinks this browser from its games.</p>

        <h2>Questions</h2>
        <p>You can reach us through <a href="https://silentkillerop.me" target="_blank" rel="noreferrer">silentkillerop.me</a>.</p>
      </article>
    </main>
  );
}
