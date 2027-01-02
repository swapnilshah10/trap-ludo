// The articles of the blog, and its list. The numbers come from
// `cargo run --release -p bot --bin classic`; run it again before changing them.
import { Board, Clip, HidePicture, type Article } from './parts';
import { BLOG, HISTORY, HOUSE, MAKING, PARCHEESI, POSTS, TEAM, WIN } from './site';

export const POST_PAGES: Article[] = [
  {
    page: BLOG,
    h1: 'The Ludo blog',
    lead: 'Strategy, rules, numbers and stories about Ludo, written by the maker of Trap Ludo. Where we give a number, we also say how we got it.',
    play: { text: 'Play Ludo', href: '/' },
    body: (
      <section aria-label="Articles">
        <ul className="posts">
          {POSTS.map((p) => <li key={p.path}><a href={p.path}>{p.title}</a><span>{p.description}</span></li>)}
        </ul>
      </section>
    ),
  },
  {
    page: WIN,
    h1: 'How to win at Ludo: six strategies, tested',
    lead: 'Capture when you can, run from danger, and push the token in front. That plan won 92% of our simulated games against random moves. Moving all tokens evenly won only 25%.',
    play: { text: 'Try the plan against a bot', href: '/new/bot' },
    body: (
      <>
        <section>
          <h2>Which Ludo strategy works best?</h2>
          <p>We let two programs play classic Ludo, 200,000 games for each line. One followed a single idea and otherwise moved at random. The other always moved at random. 50% means the idea is worth nothing.</p>
          <div className="more-table">
            <table>
              <thead><tr><th scope="col">Idea</th><th scope="col">What it does</th><th scope="col">Games won</th></tr></thead>
              <tbody>
                <tr><th scope="row">Run from danger</th><td>Moves a token that has a rival 1 to 6 squares behind, and avoids such squares</td><td>66%</td></tr>
                <tr><th scope="row">Capture</th><td>Takes every capture</td><td>65%</td></tr>
                <tr><th scope="row">Bring tokens home</th><td>Finishes a token whenever possible</td><td>54%</td></tr>
                <tr><th scope="row">Run with one</th><td>Always moves the token in front</td><td>51%</td></tr>
                <tr><th scope="row">Bring tokens out</th><td>Uses every 6 to leave the yard</td><td>43%</td></tr>
                <tr><th scope="row">Move all evenly</th><td>Always moves the last token</td><td>25%</td></tr>
                <tr><th scope="row">The whole plan</th><td>All of them together, without the last</td><td>92%</td></tr>
              </tbody>
            </table>
          </div>
        </section>
        <section>
          <h2>The plan, in order</h2>
          <ol>
            <li><b>Capture</b> if you can.</li>
            <li><b>Bring a token home</b> if the number fits.</li>
            <li><b>Bring a token out</b> with a 6.</li>
            <li><b>Move a token out of danger</b>, best onto a start square or a star.</li>
            <li>Otherwise <b>move the token in front</b>.</li>
          </ol>
        </section>
        <section>
          <h2>Why moving all tokens evenly loses</h2>
          <p>It sounds safe, but it keeps all your tokens on the open track at the same time. Each of them can be captured, and none of them gets home. A token in the home column is out of reach. So finish one, then start the next.</p>
        </section>
        <section>
          <h2>Should you always bring a token out with a 6?</h2>
          <p>Yes, if you play the rest well. This was our biggest surprise. Alone, the habit loses: more tokens on the track without care are more targets. But when we removed it from the whole plan, the plan won only 25% against its complete self. No other part mattered as much.</p>
          <div className="more-table">
            <table>
              <thead><tr><th scope="col">The plan without</th><th scope="col">wins against the whole plan</th></tr></thead>
              <tbody>
                <tr><th scope="row">Bringing tokens out</th><td>25%</td></tr>
                <tr><th scope="row">Captures</th><td>37%</td></tr>
                <tr><th scope="row">Running from danger</th><td>41%</td></tr>
                <tr><th scope="row">Bringing tokens home first</th><td>50%</td></tr>
              </tbody>
            </table>
          </div>
        </section>
        <section>
          <h2>Is there a trick to win every time, or to roll a 6?</h2>
          <p>No. A fair die does not remember and cannot be talked into a 6. Between two players who both follow the plan, each wins about half. Sites and videos that promise a sure win are selling something.</p>
        </section>
        <section>
          <h2>What changes in Trap Ludo</h2>
          <p>Hidden traps make the last part of the way risky, since rivals like to hide them where you have most to lose. Keep a second token on the move, and use ladders to jump over dangerous ground. Hide your own trap where a rival has to pass late in the race.</p>
        </section>
        <section>
          <h2>How we tested</h2>
          <p>Two players, four tokens each, and the usual rules: a 6 to leave the yard, an extra roll for a 6, a capture or a token home, safe stars, no blocks. The player who starts changes from game to game. The shares are exact to about 0.3 points. Programs are not people, and your house rules may differ. <a href="/ludo-odds">More numbers and the full method</a></p>
        </section>
      </>
    ),
  },
  {
    page: TEAM,
    h1: 'Ludo team rules: how to play 2 vs 2',
    lead: 'In team Ludo four players form two pairs. Partners sit opposite each other, do not capture each other, and win together.',
    play: { text: 'Play 2 vs 2 with friends', href: '/new/friends' },
    body: (
      <>
        <section>
          <h2>The basic team rules</h2>
          <ol>
            <li>Four players, two teams. Partners sit opposite, so the turns go back and forth between the teams.</li>
            <li>Everybody rolls and moves as in normal Ludo.</li>
            <li>You cannot capture your partner’s tokens.</li>
            <li>The team wins together, not the single player.</li>
          </ol>
        </section>
        <section>
          <h2>Agree on these before you start</h2>
          <ul>
            <li><b>When does a team win?</b> In many homes all eight tokens must be home.</li>
            <li><b>What does a finished player do?</b> Often that player goes on rolling and moves the partner’s tokens. In other homes they just watch.</li>
            <li><b>Do partners make a block?</b> If you play with blocks, decide whether two tokens of different partners count.</li>
            <li><b>May partners talk?</b> Advice at the table changes the game more than you think.</li>
          </ul>
        </section>
        <section>
          <h2>Team rules in Trap Ludo</h2>
          <ul>
            <li>Switch on Teams when you set up a game with four players. The host can change who sits where.</li>
            <li>Partners cannot knock each other out, and your partner’s trap does not hurt you.</li>
            <li>You do not see where your partner hid the trap. Nobody does.</li>
            <li>A team wins when all but one of its tokens are home. With 2 pieces each that is 3 of 4. So nobody waits for one last exact roll.</li>
            <li>A player with all tokens home gets no more turns.</li>
          </ul>
        </section>
        <section>
          <h2>Three tips for teams</h2>
          <ul>
            <li>Look at your partner’s rivals, not only at your own. Your capture may save their token.</li>
            <li>If your partner is far ahead, play the blocker: stay behind the other team’s leader and keep them nervous.</li>
            <li>Help the one who is behind. The team needs both.</li>
          </ul>
        </section>
        <section>
          <h2>Questions</h2>
          <h3>Can we play 2 vs 2 against bots?</h3>
          <p>Yes. Two friends can be one team with bots as the other, or you play alone with a bot as your partner.</p>
          <h3>How many people do we need?</h3>
          <p>One is enough, because bots take the empty seats. For the real thing bring four.</p>
        </section>
      </>
    ),
  },
  {
    page: HOUSE,
    h1: '10 Ludo house rules to try',
    lead: 'There is no single official Ludo. These ten rules are played in many homes, and each one changes the mood of the game. Pick one or two, and agree on them before the first roll.',
    play: { text: 'Play with hidden traps', href: '/' },
    body: (
      <>
        <section>
          <h2>Rules that make it faster</h2>
          <h3>1. One token starts on the board</h3>
          <p>Nobody waits for the first 6, which takes six rolls on average. This is the best cure for a boring start.</p>
          <h3>2. Leave the yard with a 1 or a 6</h3>
          <p>It cuts the average wait from six rolls to three.</p>
          <h3>3. Play with two tokens</h3>
          <p>The distance to go is half as long. Good for a lunch break, or with small children.</p>
          <h3>4. Play against the clock</h3>
          <p>Set a timer. When it rings, finish the round, and whoever got furthest wins.</p>
        </section>
        <section>
          <h2>Rules that make it meaner</h2>
          <h3>5. No going home before a capture</h3>
          <p>You may enter your home column only after you have captured at least one token. Everybody has to hunt, and games get longer.</p>
          <h3>6. Blocks</h3>
          <p>Two tokens of one colour on a square form a wall that no rival can pass. Blocks reward patience and make the leader sweat.</p>
          <h3>7. Three sixes cost you</h3>
          <p>The mild form ends your turn. The hard form also sends a token back to the yard. It happens in 1 of 216 turns, so it is more of a threat than a real danger.</p>
        </section>
        <section>
          <h2>Rules that change the game</h2>
          <h3>8. Two dice</h3>
          <p>Roll both and use them for one token or for two. You get more choice, and more to think about.</p>
          <h3>9. Partners</h3>
          <p>Two against two, sitting opposite. See <a href="/ludo-team-rules">the team rules</a>.</p>
          <h3>10. Hidden traps</h3>
          <p>Each player secretly writes down one square. Whoever stops there goes back to the yard. On paper this needs an honest memory. In <a href="/">Trap Ludo</a> the game keeps the secret, even from you.</p>
          <Clip />
        </section>
        <section>
          <h2>Which ones does Trap Ludo use?</h2>
          <p>Numbers 1, 2 and 10 are always on. You choose the tokens (3), blitz (4) and teams (9). It has no blocks, no penalty for three sixes, and one die.</p>
        </section>
      </>
    ),
  },
  {
    page: PARCHEESI,
    h1: 'Ludo vs Parcheesi vs Pachisi',
    lead: 'All three are race games on a cross-shaped board, and Pachisi is the oldest. Ludo is its English child with one die. Parcheesi is its American one with two dice, blocks and bonus moves.',
    play: { text: 'Play Ludo with traps', href: '/' },
    body: (
      <>
        <section>
          <h2>The differences in one table</h2>
          <div className="more-table">
            <table>
              <thead><tr><th scope="col">Rule</th><th scope="col">Ludo</th><th scope="col">Parcheesi</th></tr></thead>
              <tbody>
                <tr><th scope="row">Dice</th><td>One</td><td>Two, used one by one</td></tr>
                <tr><th scope="row">Leaving the yard</th><td>With a 6</td><td>With a 5, also as the sum of both dice</td></tr>
                <tr><th scope="row">Extra roll</th><td>For a 6</td><td>For doubles</td></tr>
                <tr><th scope="row">A capture gives</th><td>Often another roll</td><td>20 extra spaces</td></tr>
                <tr><th scope="row">A piece home gives</th><td>Often another roll</td><td>10 extra spaces</td></tr>
                <tr><th scope="row">Two pieces together</th><td>A block in some homes</td><td>Always a blockade</td></tr>
              </tbody>
            </table>
          </div>
          <p>Parcheesi asks for more planning, because you split two dice and can build walls. Ludo is quicker to learn and easier with children.</p>
        </section>
        <section>
          <h2>And Pachisi?</h2>
          <p>Pachisi is the traditional Indian game behind both. It was played on a cloth in the shape of a cross, with cowrie shells in place of dice, and normally by two teams of two. How many shells landed with the opening up decided the move.</p>
        </section>
        <section>
          <h2>Other board games like Ludo</h2>
          <ul>
            <li><b>Mensch ärgere Dich nicht:</b> the German classic. Short track, one die, and no mercy.</li>
            <li><b>Sorry!</b> uses cards where the others use dice.</li>
            <li><b>Trouble</b>, also known as Frustration, has its die inside a plastic dome that you press.</li>
            <li><b>Snakes and Ladders</b> is pure luck. <a href="/ludo-with-snakes-and-ladders">Here it shares a board with Ludo</a>.</li>
            <li><b>Trap Ludo</b> is our own: Ludo with snakes, ladders and one hidden trap per player.</li>
          </ul>
        </section>
        <section>
          <h2>Are Ludo and Parcheesi the same game?</h2>
          <p>No, but they are close relatives. If you know one, you learn the other in five minutes.</p>
        </section>
        <section>
          <h2>Sources</h2>
          <p><a href="https://en.wikipedia.org/wiki/Parcheesi">Parcheesi</a>, <a href="https://en.wikipedia.org/wiki/Ludo">Ludo</a> and <a href="https://en.wikipedia.org/wiki/Pachisi">Pachisi</a> on Wikipedia, and the <a href="https://www.ultraboardgames.com/parcheesi/game-rules.php">Parcheesi rules</a> at UltraBoardGames. House rules differ in all three games.</p>
        </section>
      </>
    ),
  },
  {
    page: HISTORY,
    h1: 'The history of Ludo',
    lead: 'Ludo comes from the Indian game Pachisi. It became “Ludo” in England, where it was patented in 1896 with an ordinary six-sided die. The name is Latin and means “I play”.',
    play: { text: 'Play Ludo today', href: '/' },
    body: (
      <>
        <section>
          <h2>It starts in India</h2>
          <p>Pachisi was played on a cross-shaped cloth with cowrie shells. Its close relative Chaupar used long dice. How old they are is not certain. Wikipedia places Pachisi in the sixth century, and others see older roots in the Mahabharata, where a game of dice decides the fate of a kingdom.</p>
        </section>
        <section>
          <h2>England, 1896</h2>
          <p>In the nineteenth century the game reached England. The shells gave way to one die with six sides, and the rules became simpler. Under the name Ludo it was patented in 1896.</p>
          <p>Who should get the credit is disputed. The Indian Culture portal of the Indian government names Alfred Collier and his “Royal Ludo”. The games company Jaques of London claims it for itself. We found no source that settles it.</p>
        </section>
        <section>
          <h2>One game, many names</h2>
          <ul>
            <li><b>Parcheesi</b> in the United States. <a href="/ludo-vs-parcheesi">How it differs from Ludo</a></li>
            <li><b>Parchís</b> in Spain.</li>
            <li><b>Mensch ärgere Dich nicht</b> in Germany, which means “Man, do not get angry”.</li>
            <li><b>Petits chevaux</b>, “little horses”, in France.</li>
          </ul>
        </section>
        <section>
          <h2>From the carpet to the phone</h2>
          <p>In India Ludo came home again, often printed with Snakes and Ladders on the back of the same board. During the lockdowns of 2020 many families who could not meet played it on their phones.</p>
          <p>Trap Ludo is a small new branch of this old tree. It puts the snakes and ladders from the back of the board onto the front, and adds <a href="/making-trap-ludo">one hidden trap for each player</a>.</p>
          <Board />
        </section>
        <section>
          <h2>Sources</h2>
          <ul>
            <li><a href="https://en.wikipedia.org/wiki/Ludo">Ludo</a> and <a href="https://en.wikipedia.org/wiki/Pachisi">Pachisi</a>, Wikipedia</li>
            <li><a href="https://indianculture.gov.in/timeless-trends/games/title=Chaupar/nid=3000311">Chaupar</a>, Indian Culture portal</li>
            <li><a href="https://www.jaqueslondon.co.uk/blogs/posts/history-of-ludo">The company’s own account</a>, Jaques of London</li>
          </ul>
        </section>
      </>
    ),
  },
  {
    page: MAKING,
    h1: 'Making Trap Ludo: what we changed and why',
    lead: 'The idea fits in one line: Ludo with snakes you can see and traps you can’t. Getting there took out more than it put in. These are the things we removed, and the numbers that helped us decide.',
    play: { text: 'Play the result', href: '/' },
    body: (
      <>
        <section>
          <h2>The first board was too full</h2>
          <p>It had two snakes and two ladders on every side, and 28 cells for traps. It looked like a plate of spaghetti. New players did not know where to look.</p>
          <p>Now each side has one of each, and there are 16 trap cells. The game lost nothing. You can take in the whole board at a glance.</p>
          <Board />
        </section>
        <section>
          <h2>Two dice became one</h2>
          <p>Two dice gave more choice, but every turn had to be worked out. With one die a turn is clear at once. If only one move is possible, the game plays it for you.</p>
          <p>That had a price. With one die and two pieces a beginner has few real decisions, so skill counts less. In our simulation a beginner beats the Easy bot in 73% of the games with 2 pieces and in 86% with 3. So games against bots now start with 3.</p>
        </section>
        <section>
          <h2>The fake traps went too</h2>
          <p>At first everybody also placed fake flags, and you had to guess which one was real. It sounded clever. In play it was a second game on top of the first.</p>
          <p>Now there is one trap each, and no screen shows it until it goes off or the game ends. Not even your own. That is the best part: people forget where theirs is, and everybody is nervous.</p>
          <HidePicture />
        </section>
        <section>
          <h2>A trap should be funny, not cruel</h2>
          <p>Losing a token near home hurts. So whoever steps on a trap gets a bonus roll at once, and each trap works only once. The owner’s animal laughs at you for a moment, and the game goes on.</p>
          <Clip />
        </section>
        <section>
          <h2>Bots that do not cheat</h2>
          <p>The bots get the same picture as you, without the traps. We checked this with a test that reads every message the game sends and looks for secrets. The Hard bot wins by thinking ahead, and it is only a little better than Medium, because with one die there is only so much to think about.</p>
        </section>
        <section>
          <h2>What we left out on purpose</h2>
          <p>No coins, no stakes, no ads, and no forced login. A family game should open with one link and be over before the tea is cold.</p>
        </section>
      </>
    ),
  },
];
