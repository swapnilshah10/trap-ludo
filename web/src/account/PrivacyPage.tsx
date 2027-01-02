import './account.css';
import { t } from '../i18n';
import { BackIcon } from '../ui/art/icons';
import { IconButton } from '../ui/controls';
import { go } from '../ui/router';

const Facts = ({ items }: { items: [what: string, more: string][] }) => (
  <ul>{items.map(([what, more]) => <li key={what}><b>{what}</b> {more}</li>)}</ul>
);

export function PrivacyPage({ onBack }: { onBack: () => void }) {
  return (
    <main className="page">
      <article className="label acc-page acc-privacy-page">
        <header className="page-head">
          <IconButton label={t('Back')} onClick={onBack}><BackIcon /></IconButton>
          <h1>{t('Privacy')}</h1>
        </header>
        <p className="summary">{t('You can play everything without an account. There are no ads, and we do not sell your data.')}</p>

        <h2>{t('Stored for everyone')}</h2>
        <Facts items={[
          [t('A random browser id.'), t('It is kept in a cookie and links your games to this browser.')],
          [t('The games you play.'), t('We keep the names used in them, the room options, the type of trap and all moves.')],
          [t('Your daily boards.'), t('For each one we keep the board number, your rolls, how long you took and when you finished.')],
          [t('Simple usage events.'), t('An example is “tutorial finished”, with the kind of device: phone, tablet or desktop. They are removed after 180 days.')],
        ]} />

        <h2>{t('Stored when you sign in')}</h2>
        <Facts items={[
          [t('Your Google account id.'), t('It tells us that it is you next time.')],
          [t('Your email.'), t('We never show it to anyone.')],
          [t('Your name and picture.'), t('You can change the name.')],
          [t('A sign-in cookie.'), t('It keeps you signed in on this browser.')],
        ]} />

        <h2>{t('What other players see')}</h2>
        <p>{t('People you met in online games see the name you last played under and their record against you: games, wins and traps.')}</p>
        <p>{t('With an account they see it until you delete the account. Without one, they see it until this browser has been inactive for 180 days.')}</p>

        <h2>{t('Not stored')}</h2>
        <ul>
          <li>{t('your IP address in the game’s database')}</li>
          <li>{t('the name and version of your browser')}</li>
          <li>{t('chat messages')}</li>
          <li>{t('your location in the game’s database')}</li>
          <li>{t('your contacts')}</li>
        </ul>

        <h2>{t('Kept only on your device')}</h2>
        <p>{t('Your browser remembers the name you typed, your settings and language, which tips you have seen, your last daily result, and the keys to your last rooms.')}</p>
        <p>{t('A picture that you share is drawn on your device. We never receive it.')}</p>

        <h2>{t('Other companies')}</h2>
        <Facts items={[
          ['Cloudflare.', t('This site runs behind it, so it processes all traffic between you and the game.')],
          ['Google.', t('Your browser contacts Google only when you open the sign-in window, and later to load your profile picture.')],
          ['Google Analytics.', t('It counts visits and game events with cookies, and sees your kind of device, your rough location and the site you came from. It is off if your device uses a European time zone.')],
        ]} />

        <h2>{t('Delete everything')}</h2>
        <Facts items={[
          [t('With an account:'), t('Open My stats and press “Delete my account”. Your account, stats, daily results and sign-ins are deleted. Finished games stay, but your name in them becomes “Player” and nothing links them to you.')],
          [t('As a guest:'), t('Clear this site’s data in your browser. That cuts the link between you and your games. What we know about a browser’s daily boards is removed after 180 days without activity.')],
        ]} />
        <p><a href="/me" onClick={(e) => { e.preventDefault(); go('/me'); }}>{t('Open My stats')}</a></p>

        <h2>{t('Questions')}</h2>
        <p>{t('You can reach us through this website:')} <a href="https://silentkillerop.me" target="_blank" rel="noreferrer">silentkillerop.me</a></p>
      </article>
    </main>
  );
}
