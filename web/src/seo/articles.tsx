// The pages in ARTICLES as plain HTML without any script. Only the build uses
// this file. The facts come from docs/RULES.md: change them together.
import { INDIAN_PAGES } from './indian';
import { Board, Clip, type Article } from './parts';
import { POST_PAGES } from './posts';
import { LanguageLinks, LanguageSwitch, PageLinks } from './More';
import { COMPUTER, FRIENDS, HOME, ODDS, OFFLINE, PASS, RULES, SNAKES, TWO, type PageInfo } from './site';

const PLAY_PAGES: Article[] = [
  {
    page: SNAKES,
    h1: 'Ludo with snakes and ladders',
    lead: 'Most games offer Ludo or Snakes and Ladders. Trap Ludo puts both on one board: you race around a Ludo track, and the track has snakes, ladders and hidden traps.',
    play: { text: 'Play it now', href: '/new/bot' },
    body: (
      <>
        <Board />
        <section>
          <h2>How snakes and ladders work on a Ludo board</h2>
          <p>The track has 52 cells, like a normal Ludo board. Each of the four sides has one ladder and one snake, and all sides are the same, so nobody has a better start.</p>
          <ul>
            <li><b>Ladder:</b> stop at its foot and you climb 7 cells forward.</li>
            <li><b>Snake:</b> stop on its head and you slide 7 cells back.</li>
            <li><b>Passing over</b> a snake or a ladder does nothing. Only the cell where you stop counts.</li>
          </ul>
          <p>A slide can also hit somebody. If a rival’s token stands at the other end and that cell is not safe, the token goes back to its yard.</p>
        </section>
        <section>
          <h2>And then there are the traps</h2>
          <p>Before the first roll each player hides one trap on one of 16 cells, or two traps if everybody plays with one token. The top of a ladder and the tail of a snake are allowed too, so a lucky climb may end badly.</p>
          <Clip />
          <p>A trap sends a rival’s token back to the yard and is then used up. Your own trap never hurts you. The player who was caught gets a bonus roll as a comfort.</p>
        </section>
        <section>
          <h2>More choice than in Snakes and Ladders</h2>
          <p>In Snakes and Ladders the die decides everything. Here you have several tokens, so most rolls give you a choice: climb a ladder, leave the snake’s head alone, knock out a rival, or stay on a safe star and wait.</p>
        </section>
        <section>
          <h2>Questions</h2>
          <h3>Is this the same as Snake Ludo?</h3>
          <p>Snake Ludo is a loose name for Ludo boards with snakes on the track. Trap Ludo is one of them, with its own rules for hidden traps.</p>
          <h3>How many people can play?</h3>
          <p>Two to four, <a href="/ludo-with-friends">online with friends</a>, <a href="/pass-and-play-ludo">on one phone</a> or <a href="/ludo-vs-computer">against the computer</a>.</p>
          <h3>Is there a board that changes?</h3>
          <p>Yes. The <a href="/daily">daily board</a> moves the snakes, ladders and trap cells from day to day.</p>
        </section>
      </>
    ),
  },
  {
    page: FRIENDS,
    h1: 'Play Ludo with friends online',
    lead: 'Open a private room, send one link, and play. Your friends do not need an account or an app, only a browser.',
    play: { text: 'Open a room', href: '/new/friends' },
    body: (
      <>
        <section>
          <h2>Start a game in three steps</h2>
          <ol>
            <li><b>Open a room.</b> Choose 2, 3 or 4 players and how many pieces each one gets.</li>
            <li><b>Invite.</b> Send the link by WhatsApp or any other app, or read out the 5-letter room code.</li>
            <li><b>Start.</b> Everybody hides one trap, and the first player rolls. Bots can take the empty seats.</li>
          </ol>
        </section>
        <Board />
        <section>
          <h2>Made for friends who are far apart</h2>
          <ul>
            <li>Chat and stickers at the table. You can mute anyone.</li>
            <li>A turn takes 30 seconds at most, so nobody waits forever.</li>
            <li>Lost your connection? A bot plays for you until you are back in your seat.</li>
            <li>One tap for a rematch. The room counts who has won how often.</li>
          </ul>
        </section>
        <section>
          <h2>Teams, blitz and mixed traps</h2>
          <p><b>Teams:</b> four players, two against two. Partners sit opposite each other, cannot knock each other out, and win together.</p>
          <p><b>Blitz:</b> 2 minutes on the clock and 8 seconds a turn. Whoever got furthest wins.</p>
          <p><b>Mixed traps:</b> choose what your trap does. It can send a token home, freeze a player, swap places or steal a turn.</p>
        </section>
        <section>
          <h2>Questions</h2>
          <h3>Can strangers join my room?</h3>
          <p>Only people with your link or code can join. There is no public list of rooms.</p>
          <h3>Does everyone need the same kind of phone?</h3>
          <p>No. Android, iPhone, tablet and computer can play in one room.</p>
          <h3>What if we all sit in the same place?</h3>
          <p>Then one phone is enough. Use <a href="/pass-and-play-ludo">pass and play</a>.</p>
        </section>
      </>
    ),
  },
  {
    page: COMPUTER,
    h1: 'Play Ludo against the computer',
    lead: 'No friends around? Take on one, two or three bots. They roll the same die as you, and they hide traps too.',
    play: { text: 'Play a bot', href: '/new/bot' },
    body: (
      <>
        <section>
          <h2>Three levels</h2>
          <ul>
            <li><b>Easy</b> makes plenty of mistakes. It is meant for your first games.</li>
            <li><b>Medium</b> weighs every move: how far each token still has to go, and which ones are in danger.</li>
            <li><b>Hard</b> also thinks ahead over the next rolls. You find it in classic games with two or more pieces each.</li>
          </ul>
          <p>With more than one bot, all of them play at the level you choose.</p>
        </section>
        <section>
          <h2>How strong are they?</h2>
          <p>We let the levels play 20,000 games against each other, two players with 3 pieces each. Medium beat Easy in 92% of the games, and Hard beat Medium in 54%. A program that moves like a beginner beat Easy in 86%. These are programs, not people, so your own result will differ.</p>
        </section>
        <section>
          <h2>Do the bots cheat?</h2>
          <p>No. A bot sees what you see: the board, the tokens and the die. It does not know where your trap is, and the die does not favour it. Ludo has a lot of luck, so even an Easy bot wins sometimes.</p>
        </section>
        <section>
          <h2>Ludo offline against bots</h2>
          <p>Open Trap Ludo once with a connection. After that Easy and Medium also work without internet, because the whole game runs on your device. An unfinished offline game waits for you. Hard needs the server, so it is only there when you are online.</p>
        </section>
        <section>
          <h2>Tips to beat the computer</h2>
          <ul>
            <li>Bring a second token out early. With one token the die decides for you.</li>
            <li>Stop on start cells and stars when a rival is close behind. Nobody can knock you out there.</li>
            <li>Stay more than 6 cells ahead of a rival, or behind them.</li>
            <li>Hide your trap where the rival has to pass late in the race. A long way back hurts most.</li>
          </ul>
        </section>
        <section>
          <h2>Questions</h2>
          <h3>How many pieces do I play with?</h3>
          <p>Games against bots start with 3 pieces each. You can change that to 1, 2 or 4.</p>
          <h3>Does the clock run when I lose my connection?</h3>
          <p>No. Alone against bots the game waits for you.</p>
          <h3>I am new to this. Where do I start?</h3>
          <p>With the 1-minute lesson on the <a href="/">start page</a>, or with <a href="/how-to-play">the rules in 11 steps</a>.</p>
        </section>
      </>
    ),
  },
  {
    page: PASS,
    h1: 'Pass and play Ludo on one phone',
    lead: 'One phone or tablet, 2 to 4 people, and no internet needed. Good for trains, waiting rooms and the sofa.',
    play: { text: 'Start on this device', href: '/new/local' },
    body: (
      <>
        <section>
          <h2>How it works</h2>
          <ol>
            <li>Choose 2, 3 or 4 players and type the names. Bots can fill the other seats.</li>
            <li>Pass the phone around once. Each player gets it alone and hides one trap.</li>
            <li>Put it on the table. Roll when it is your turn, and move a token.</li>
          </ol>
          <p>No trap is shown again before the game ends, so nobody has to look away while you play.</p>
        </section>
        <section>
          <h2>Ludo for two players</h2>
          <p>With two players you sit on opposite sides of the board. Both have the same distance to go and meet the same snakes and ladders. Two pieces each make a quick game. Take four for a long one.</p>
        </section>
        <section>
          <h2>Playing without internet</h2>
          <p>Visit the site once while you are online. Your browser keeps the game, and pass and play then works in flight mode too. You can also add it to your home screen like an app. If you close the page in the middle of an offline game, it is still there when you come back.</p>
        </section>
        <section>
          <h2>Questions</h2>
          <h3>Is there a time limit?</h3>
          <p>A roll and its move have 30 seconds, and 8 in blitz. If nobody taps, the game plays that turn.</p>
          <h3>Can we play two against two?</h3>
          <p>Yes. With four players, switch on Teams. Partners sit opposite each other.</p>
          <h3>Does it work on a tablet?</h3>
          <p>Yes, and on a laptop. The board grows with the screen.</p>
          <h3>What if one of us is somewhere else?</h3>
          <p>Then open <a href="/ludo-with-friends">a room for friends online</a>.</p>
        </section>
      </>
    ),
  },
  {
    page: RULES,
    h1: 'Ludo rules, classic and with traps',
    lead: 'These are the usual rules of classic Ludo. Families play many versions, so agree on the open points before you start. The table shows what Trap Ludo does.',
    play: { text: 'Try Trap Ludo', href: '/' },
    body: (
      <>
        <section>
          <h2>Classic Ludo in short</h2>
          <ol>
            <li>Two to four players have four tokens each, and all of them start in the yard.</li>
            <li>Roll one die on your turn. You need a 6 to bring a token from the yard to your start square.</li>
            <li>Move one token clockwise by the number you rolled.</li>
            <li>Land on a rival’s token and it goes back to its yard, unless it stands on a safe square.</li>
            <li>A 6 gives you another roll. <a href="/ludo-odds">How often does that happen?</a></li>
            <li>After a full round the token turns into your coloured home column. You need the exact number to get home.</li>
            <li>The first player with all four tokens home wins.</li>
          </ol>
        </section>
        <section>
          <h2>Classic Ludo and Trap Ludo compared</h2>
          <div className="more-table">
            <table>
              <thead><tr><th scope="col">Rule</th><th scope="col">Classic Ludo</th><th scope="col">Trap Ludo</th></tr></thead>
              <tbody>
                <tr><th scope="row">Tokens</th><td>4 each</td><td>1 to 4 each, you choose</td></tr>
                <tr><th scope="row">First token</th><td>In the yard</td><td>Already on the start cell</td></tr>
                <tr><th scope="row">Leaving the yard</th><td>With a 6</td><td>With a 1 or a 6</td></tr>
                <tr><th scope="row">Extra roll</th><td>After a 6. Often also after a capture or a token home</td><td>After moving with a 6, a knock-out, a token home, or falling into a trap</td></tr>
                <tr><th scope="row">Three sixes</th><td>Often the turn is lost</td><td>No penalty, but a turn has at most three rolls</td></tr>
                <tr><th scope="row">Two tokens on a square</th><td>In many versions a block that nobody can pass</td><td>No blocks</td></tr>
                <tr><th scope="row">On the track</th><td>Nothing</td><td>Snakes, ladders and hidden traps</td></tr>
                <tr><th scope="row">End</th><td>First player home wins, and others may play on</td><td>First player home wins. With 3 or 4 players, the others play on for the next places</td></tr>
              </tbody>
            </table>
          </div>
        </section>
        <section>
          <h2>Questions people argue about</h2>
          <h3>What happens after three sixes in a row?</h3>
          <p>In many homes the turn is over and the third six does not count. Some also send the last token back. There is no single official rule, so decide it before the game.</p>
          <h3>Which squares are safe?</h3>
          <p>Usually the four start squares and the squares with a star. In Trap Ludo those are safe from knock-outs, and no trap can be hidden there.</p>
          <h3>Do I need the exact number to get home?</h3>
          <p>Yes, in both games. If the number is too big, move another token, or the turn passes.</p>
          <h3>Can two people play Ludo?</h3>
          <p>Yes. They normally take opposite sides, so both start at the same distance from each other.</p>
          <h3>How do team rules work?</h3>
          <p>Four players make two pairs who sit opposite each other. In Trap Ludo partners cannot knock each other out, and a pair wins when all but one of its tokens are home.</p>
        </section>
        <section>
          <h2>Learn the version with traps</h2>
          <p>Read <a href="/how-to-play">how to play Trap Ludo in 11 steps</a>, or see <a href="/ludo-with-snakes-and-ladders">how snakes and ladders fit on a Ludo board</a>.</p>
        </section>
      </>
    ),
  },
  {
    page: ODDS,
    h1: 'Ludo odds: how long, how lucky, who goes first',
    lead: 'A two-player game of classic Ludo takes about 170 rolls of the die. Going first helps very little: the first player wins 50.8% of the games. Good moves matter more than most people think. We simulated 200,000 games for each case.',
    play: { text: 'Play Trap Ludo', href: '/' },
    body: (
      <>
        <section>
          <h2>How long does a game of Ludo take?</h2>
          <p>With two players it takes about 170 rolls in total, with three about 280, and with four about 430. At five seconds a roll that is roughly 14, 24 and 36 minutes.</p>
          <div className="more-table">
            <table>
              <thead><tr><th scope="col">Players</th><th scope="col">Rolls in a game, average</th><th scope="col">Middle half of all games</th></tr></thead>
              <tbody>
                <tr><th scope="row">2</th><td>170</td><td>151 to 186</td></tr>
                <tr><th scope="row">3</th><td>282</td><td>244 to 315</td></tr>
                <tr><th scope="row">4</th><td>429</td><td>363 to 488</td></tr>
              </tbody>
            </table>
          </div>
          <p>Captures make the difference. There are about 3 in a game of two, 10 with three players, and 22 with four. Each one sends a token back to the yard.</p>
        </section>
        <section>
          <h2>Does going first help in Ludo?</h2>
          <p>Hardly. With two players the one who starts wins 50.8% of the games. With four players the first wins 25.3% and the last 24.8%, where 25% would be equal. With three players we found no advantage.</p>
        </section>
        <section>
          <h2>Is Ludo luck or skill?</h2>
          <p>Both. Between two equal players the die decides. But a player with a simple plan wins 92% of the games against one who moves tokens at random, and 79% against three of them.</p>
          <p>The plan is short, and we tested each part of it in <a href="/how-to-win-ludo">how to win at Ludo</a>: capture if you can, then bring a token home, then bring a token out, then get away from a rival who is 1 to 6 squares behind. Otherwise move the token in front.</p>
        </section>
        <section>
          <h2>How long do you wait for a 6?</h2>
          <p>Six rolls on average. The chance of at least one 6 is 52% in four rolls, 67% in six, and 84% in ten. About one time in six you are still waiting after ten rolls.</p>
          <p>Trap Ludo lets a token out with a 1 or a 6, which cuts the average to three rolls.</p>
        </section>
        <section>
          <h2>What are the odds of three sixes in a row?</h2>
          <p>1 in 216, or about 0.5%, each time a turn begins.</p>
        </section>
        <section>
          <h2>How we counted</h2>
          <p>
            All players in these numbers are programs that follow the plan above. The rules: four tokens each, all in the yard at the start, and a 6 to bring one out.
            A 6, a capture and a token home each give another roll. A third 6 in a row is not played and ends the turn. Start squares and stars are safe, there are no blocks,
            and the exact number is needed to get home. The game ends when one player has all four tokens home.
          </p>
          <p>The winning shares are exact to about 0.3 points. House rules change the results, and so do real people, who think longer than five seconds. A second program, written separately, gave the same results for random moves. The waiting times for a 6 are plain arithmetic.</p>
          <p>Read <a href="/ludo-rules">the classic Ludo rules</a> for the details.</p>
        </section>
      </>
    ),
  },
  {
    page: TWO,
    h1: '2 player Ludo',
    lead: 'Ludo works well with two. The game is quick, every capture hurts, and you never wait long for your turn. Play a friend by link, on one phone, or against the computer.',
    play: { text: 'Invite a friend', href: '/new/friends' },
    body: (
      <>
        <section>
          <h2>Three ways to play with two</h2>
          <ul>
            <li><b>Two phones.</b> Open a room for 2 players and send the link. Your friend taps it and sits down. <a href="/new/friends">Open a room</a></li>
            <li><b>One phone.</b> Put it between you and take turns. It also works offline. <a href="/new/local">Start on this device</a></li>
            <li><b>You and a bot.</b> Easy, Medium or Hard. <a href="/new/bot">Play a bot</a></li>
          </ul>
        </section>
        <Board />
        <section>
          <h2>What is different with two players</h2>
          <p>You sit on opposite sides of the board, so both of you start half a round apart. The other two yards stay empty.</p>
          <p>In our simulation of classic Ludo a game of two takes about 170 rolls, against 430 with four players. There are only about 3 captures in a whole game, and 22 with four. So one capture at the right moment can decide it. The player who starts wins 50.8% of the games, which is almost fair. <a href="/ludo-odds">See all the numbers</a></p>
        </section>
        <section>
          <h2>How many pieces should you take?</h2>
          <p>One piece each is a pure race, and the better player hardly has an edge. Two make a quick game. Three or four give you real choices. We suggest 3 when you play a bot.</p>
        </section>
        <section>
          <h2>Questions</h2>
          <h3>Can two players use two colours each?</h3>
          <p>In classic Ludo some families do that, and each player moves two sets of tokens. Trap Ludo gives each player one colour. For a fuller board add two bots.</p>
          <h3>Is it good for couples who live apart?</h3>
          <p>Yes. The room has chat and stickers, counts your wins, and a rematch is one tap away.</p>
        </section>
      </>
    ),
  },
  {
    page: OFFLINE,
    h1: 'Play Ludo offline, without internet',
    lead: 'Open Trap Ludo once while you are online. After that you can play against bots or with friends on one phone without any connection. There is no app to download.',
    play: { text: 'Play now', href: '/new/bot' },
    body: (
      <>
        <section>
          <h2>How to get it ready</h2>
          <ol>
            <li>Open the start page while you have internet, and wait a few seconds. The browser keeps a copy of the game.</li>
            <li>If you like, add it to your home screen. On Android use “Install” or “Add to Home screen” in the browser menu. On an iPhone use the Share button.</li>
            <li>Switch on flight mode and try it. The game starts as usual.</li>
          </ol>
        </section>
        <section>
          <h2>What works offline</h2>
          <div className="more-table">
            <table>
              <thead><tr><th scope="col">Game</th><th scope="col">Offline</th><th scope="col">Good to know</th></tr></thead>
              <tbody>
                <tr><th scope="row">Bots</th><td>Yes, Easy and Medium</td><td>Hard needs the server</td></tr>
                <tr><th scope="row">Pass and play</th><td>Yes</td><td>2 to 4 players on one device</td></tr>
                <tr><th scope="row">Lesson and rules</th><td>Yes</td><td>Learn in 1 minute</td></tr>
                <tr><th scope="row">Friends by link</th><td>No</td><td>Each phone needs a connection</td></tr>
                <tr><th scope="row">Daily board</th><td>No</td><td>Everybody plays the same one, so it comes from the server</td></tr>
              </tbody>
            </table>
          </div>
        </section>
        <section>
          <h2>Questions</h2>
          <h3>Does my game survive if I close the page?</h3>
          <p>Yes. An offline game is saved on your device and goes on where you stopped.</p>
          <h3>Do offline games count in my stats?</h3>
          <p>No. Only games against bots and friends that you play online are counted.</p>
          <h3>How much space does it need?</h3>
          <p>Only a few megabytes, because it is a web page and not an app.</p>
        </section>
      </>
    ),
  },
];
const ALL = [...PLAY_PAGES, ...POST_PAGES, ...INDIAN_PAGES];

const DATES = { en: 'en-GB', hi: 'hi-IN', mr: 'mr-IN', gu: 'gu-IN' };
const day = (page: PageInfo) => new Intl.DateTimeFormat(DATES[page.lang ?? 'en'], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC', numberingSystem: 'latn' }).format(new Date(page.changed));
const WORDS = {
  en: { free: 'Free, in your browser, no login', by: 'By the maker of Trap Ludo. Updated', privacy: 'Privacy', games: 'More games by silentkillerop.me', blog: 'Blog' },
  hi: { free: 'फ्री, ब्राउज़र में, बिना लॉगिन', by: 'Trap Ludo बनाने वाले की ओर से। अपडेट:', privacy: 'प्राइवेसी', games: 'silentkillerop.me के और गेम', blog: 'ब्लॉग (अंग्रेज़ी)' },
  mr: { free: 'फ्री, ब्राउझरमध्ये, लॉगिनशिवाय', by: 'Trap Ludo बनवणाऱ्याकडून. अपडेट:', privacy: 'प्रायव्हसी', games: 'silentkillerop.me चे आणखी गेम', blog: 'ब्लॉग (इंग्रजी)' },
  gu: { free: 'ફ્રી, બ્રાઉઝરમાં, લોગિન વગર', by: 'Trap Ludo બનાવનાર તરફથી. અપડેટ:', privacy: 'પ્રાઇવસી', games: 'silentkillerop.me ની બીજી ગેમ', blog: 'બ્લોગ (અંગ્રેજી)' },
};

export function articleOf(page: PageInfo): Article {
  const found = ALL.find((a) => a.page === page);
  if (!found) throw new Error(`No text for ${page.path}`);
  return found;
}

export const ArticlePage = ({ page, h1, lead, play, body }: Article) => {
  const words = WORDS[page.lang ?? 'en'];
  return (
    <>
      <header className="doc-top">
        <a href={HOME.path}>Trap Ludo</a> <a className="doc-blog" href="/blog">{words.blog}</a>
        {page.lang && <LanguageSwitch now={page.lang} />}
      </header>
      <main className="more doc">
        <h1>{h1}</h1>
        <p className="doc-lead">{lead}</p>
        <p className="doc-play"><a className="btn btn-gold big" href={play.href}>{play.text}</a> <span>{words.free}</span></p>
        <p className="doc-date">{words.by} <time dateTime={page.changed}>{day(page)}</time></p>
        {body}
        <p className="doc-play"><a className="btn btn-gold big" href={play.href}>{play.text}</a></p>
        {page.lang ? <LanguageLinks not={page} /> : <PageLinks not={page} />}
      </main>
      <footer className="doc-foot"><a href="/privacy">{words.privacy}</a> <a href="https://silentkillerop.me">{words.games}</a></footer>
    </>
  );
};
