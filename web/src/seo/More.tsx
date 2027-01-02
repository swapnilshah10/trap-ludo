// Plain text for people who come from a search, below the screens of the app.
// English only, like the pages it links to.
import { language } from '../i18n';
import { DAILY, GUJARATI, HINDI, HINDI_RULES, HOME, LINKS, MARATHI, type PageInfo } from './site';

export const PageLinks = ({ not }: { not: PageInfo }) => (
  <nav className="more-links" aria-label="More about Trap Ludo">
    {LINKS.map(([name, pages]) => (
      <div key={name}>
        <h2>{name}</h2>
        <ul>{pages.filter((p) => p !== not).map((p) => <li key={p.path}><a href={p.path} lang={p.lang}>{p.link}</a></li>)}</ul>
      </div>
    ))}
  </nav>
);

const SWITCH: [lang: string, name: string, href: string][] = [
  ['en', 'English', HOME.path], ['hi', 'हिन्दी', HINDI.path], ['mr', 'मराठी', MARATHI.path], ['gu', 'ગુજરાતી', GUJARATI.path],
];

/** The top row of a page in Hindi, Marathi or Gujarati: the same in the other languages. */
export const LanguageSwitch = ({ now }: { now: string }) => (
  <nav className="doc-lang" aria-label="Language">
    {SWITCH.map(([lang, name, href]) => <a key={lang} href={href} lang={lang} aria-current={lang === now || undefined}>{name}</a>)}
  </nav>
);

const IN_LANGUAGE = {
  hi: { play: 'खेलो', read: 'पढ़ो', game: 'गेम खेलो', daily: 'आज का बोर्ड', guide: 'खेलने का तरीक़ा', rules: 'लूडो के नियम', other: 'दूसरी भाषाएँ' },
  mr: { play: 'खेळा', read: 'वाचा', game: 'गेम खेळा', daily: 'आजचा बोर्ड', guide: 'कसं खेळायचं', rules: '', other: 'इतर भाषा' },
  gu: { play: 'રમો', read: 'વાંચો', game: 'ગેમ રમો', daily: 'આજનું બોર્ડ', guide: 'કેવી રીતે રમવું', rules: '', other: 'બીજી ભાષાઓ' },
};

/** The links at the foot of those pages, in their own words. The app opens in the language too. */
export function LanguageLinks({ not }: { not: PageInfo }) {
  const lang = not.lang as keyof typeof IN_LANGUAGE;
  const words = IN_LANGUAGE[lang];
  const pages = [HINDI, MARATHI, GUJARATI].filter((p) => p !== not);
  return (
    <nav className="more-links" aria-label="Trap Ludo">
      <div>
        <h2>{words.play}</h2>
        <ul>
          <li><a href={`/?lang=${lang}`}>{words.game}</a></li>
          <li><a href={`/daily?lang=${lang}`}>{words.daily}</a></li>
        </ul>
      </div>
      <div>
        <h2>{words.read}</h2>
        <ul>
          <li><a href={`/how-to-play?lang=${lang}`}>{words.guide}</a></li>
          {words.rules && not !== HINDI_RULES && <li><a href={HINDI_RULES.path}>{words.rules}</a></li>}
        </ul>
      </div>
      <div>
        <h2>{words.other}</h2>
        <ul>
          {pages.map((p) => <li key={p.path}><a href={p.path} lang={p.lang}>{p.link}</a></li>)}
          <li><a href={HOME.path} lang="en">English</a></li>
        </ul>
      </div>
    </nav>
  );
}

export function HomeMore() {
  if (language() !== 'en') return null;
  return (
    <div className="more">
      <section>
        <h2>What is Trap Ludo?</h2>
        <p>
          Trap Ludo is a free online board game for 2 to 4 players: Ludo with snakes and ladders on the track, and one hidden trap for each player.
          You race your tokens around the board as usual. But before the first roll everyone secretly picks a cell for a trap, and nobody knows where it is until somebody steps on it or the game ends.
        </p>
        <p>It runs in the browser on phones, tablets and computers. There is nothing to download, you do not need an account, and there are no ads, coins or stakes.</p>
      </section>
      <section>
        <h2>Four ways to play</h2>
        <ul>
          <li><b>With friends online.</b> Open a room, send the link or the 5-letter code, and start with 2 to 4 players. <a href="/ludo-with-friends">Ludo with friends</a></li>
          <li><b>On one phone.</b> Pass it around the table. This also works without internet. <a href="/pass-and-play-ludo">Pass and play</a></li>
          <li><b>Against the computer.</b> Up to three bots, from Easy to Hard. <a href="/ludo-vs-computer">Ludo vs computer</a></li>
          <li><b>The daily board.</b> One puzzle a day, the same for everybody. <a href="/daily">Daily Ludo puzzle</a></li>
        </ul>
      </section>
      <section>
        <h2>From the blog</h2>
        <ul>
          <li><a href="/how-to-win-ludo">How to win at Ludo</a>: six strategies, tested in 200,000 games each.</li>
          <li><a href="/ludo-odds">Ludo odds</a>: how long a game takes, and whether going first helps.</li>
          <li><a href="/ludo-house-rules">10 Ludo house rules</a> to make the next game different.</li>
        </ul>
      </section>
      <section>
        <h2>Questions</h2>
        <h3>Is it free?</h3>
        <p>Yes, this Ludo game is free, all of it. You cannot buy anything in it.</p>
        <h3>Do I need to log in?</h3>
        <p>No. Type a name and play. If you sign in with Google, your stats and your daily streak follow you to other devices.</p>
        <h3>How long does a game take?</h3>
        <p>You choose 1 to 4 pieces each, and fewer pieces make a shorter game. Blitz puts 2 minutes on the clock.</p>
        <h3>How is it different from normal Ludo?</h3>
        <p>A 1 or a 6 brings a token out, the track has snakes and ladders, and each player hides a trap. <a href="/ludo-rules">Compare it with the classic Ludo rules</a>.</p>
      </section>
      <PageLinks not={HOME} />
    </div>
  );
}

export function DailyMore() {
  if (language() !== 'en') return null;
  return (
    <div className="more">
      <section>
        <h2>How the daily Ludo puzzle works</h2>
        <p>
          Every day at midnight, India time, a new board opens. Milo has hidden two traps on it. You have two tokens, and everybody in the world gets
          the same rolls in the same order, so only your choices count.
        </p>
        <p>The score is the number of rolls you need to bring both tokens home. Your first finished run counts. There is no time limit, and you can take a break and come back the same day.</p>
        <p>Six boards with different snakes and ladders take turns. Finish one every day to build a streak.</p>
      </section>
      <PageLinks not={DAILY} />
    </div>
  );
}
