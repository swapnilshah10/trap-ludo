// Every page that search engines may list. The app takes its titles from here,
// and the build writes the pages, sitemap.xml, robots.txt and llms.txt from it.
// Each page answers one search of its own; do not add a second one for the same search.
export const ORIGIN = 'https://ludo.silentkillerop.me';

export interface PageInfo {
  path: string;
  title: string; // up to about 60 characters
  description: string; // up to about 155 characters
  link: string; // what other pages call it
  changed: string; // day of the last real change of the text, for the sitemap
}

export const HOME: PageInfo = {
  path: '/',
  title: 'Trap Ludo: Play Ludo Online with Friends, No Login',
  description: 'Free Ludo with snakes you can see and traps you can’t. Play online with friends by link, on one phone, or against a bot. No login, no download, no ads.',
  link: 'Play Trap Ludo',
  changed: '2027-01-01',
};
export const GUIDE: PageInfo = {
  path: '/how-to-play',
  title: 'How to play Trap Ludo: rules in 11 steps',
  description: 'The rules of Trap Ludo in 11 short steps with pictures: leaving the yard, snakes, ladders, hidden traps, knock-outs, bonus rolls and getting home.',
  link: 'How to play Trap Ludo',
  changed: '2027-01-01',
};
export const DAILY: PageInfo = {
  path: '/daily',
  title: 'Daily Ludo Puzzle: One New Board Every Day | Trap Ludo',
  description: 'A new Ludo puzzle every day. Everybody gets the same board and the same rolls. Bring two tokens home past two hidden traps in as few rolls as you can.',
  link: 'Daily Ludo puzzle',
  changed: '2027-01-01',
};
export const PRIVACY: PageInfo = {
  path: '/privacy',
  title: 'Privacy | Trap Ludo',
  description: 'What Trap Ludo stores, what it does not store, and how to delete it. No account needed, no ads, and no data sold.',
  link: 'Privacy',
  changed: '2027-01-01',
};
export const SNAKES: PageInfo = {
  path: '/ludo-with-snakes-and-ladders',
  title: 'Ludo with Snakes and Ladders on One Board, Free Online',
  description: 'Snake Ludo online: a real Ludo board with snakes, ladders and hidden traps on the track. See how it works, then play free in your browser.',
  link: 'Ludo with snakes and ladders',
  changed: '2027-01-01',
};
export const FRIENDS: PageInfo = {
  path: '/ludo-with-friends',
  title: 'Ludo with Friends Online: Private Room, No Login',
  description: 'Open a private Ludo room, send the link, and play with 2 to 4 friends in the browser. No login, no app and no download. Chat, teams and rematch included.',
  link: 'Ludo with friends online',
  changed: '2027-01-01',
};
export const COMPUTER: PageInfo = {
  path: '/ludo-vs-computer',
  title: 'Ludo vs Computer: Free Bots from Easy to Hard',
  description: 'Play Ludo against the computer in your browser. One to three bots, three levels, 1 to 4 pieces each. Easy and Medium also work offline.',
  link: 'Ludo vs computer',
  changed: '2027-01-01',
};
export const PASS: PageInfo = {
  path: '/pass-and-play-ludo',
  title: 'Pass and Play Ludo: 2 to 4 Players on One Phone',
  description: 'Ludo for 2, 3 or 4 players on the same phone or tablet, free in the browser. Works offline after the first visit. Nobody sees where you hid your trap.',
  link: 'Pass and play on one phone',
  changed: '2027-01-01',
};
export const RULES: PageInfo = {
  path: '/ludo-rules',
  title: 'Ludo Rules: Sixes, Safe Squares and Getting Home',
  description: 'Classic Ludo rules in plain words: who starts, when a token leaves, three sixes, safe squares and the exact roll home. Plus what Trap Ludo changes.',
  link: 'Classic Ludo rules',
  changed: '2027-01-01',
};
export const ODDS: PageInfo = {
  path: '/ludo-odds',
  title: 'Ludo Odds: Game Length, Going First, Luck and Skill',
  description: 'How long is a Ludo game? Does going first help? Is it luck or skill? Answers from 200,000 simulated games for each case, with the method and its limits.',
  link: 'Ludo odds and statistics',
  changed: '2027-01-01',
};

/** Pages of plain HTML, which the app itself does not know. */
export const ARTICLES = [SNAKES, FRIENDS, COMPUTER, PASS, RULES, ODDS];
export const PAGES = [HOME, GUIDE, DAILY, ...ARTICLES, PRIVACY];
