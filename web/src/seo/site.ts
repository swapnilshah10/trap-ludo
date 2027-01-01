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
  lang?: 'hi' | 'mr' | 'gu';
}

export const HOME: PageInfo = {
  path: '/',
  title: 'Ludo Game Online: Play Free with Friends | Trap Ludo',
  description: 'Free Ludo game with snakes you can see and traps you can’t. Play online with friends by link, on one phone or against a bot. No login, download or ads.',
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

export const TWO: PageInfo = {
  path: '/ludo-2-player',
  title: '2 Player Ludo: Play Online or on One Phone, Free',
  description: 'Ludo for two players, free in the browser. Play a friend by link, share one phone, or face the computer. With tips and numbers for games of two.',
  link: '2 player Ludo',
  changed: '2027-01-01',
};
export const OFFLINE: PageInfo = {
  path: '/ludo-offline',
  title: 'Ludo Offline: Play Without Internet, No Download',
  description: 'Play Ludo without internet in your browser. Open the page once, and bots and pass and play work offline, even in flight mode. Nothing to install.',
  link: 'Ludo offline',
  changed: '2027-01-01',
};
export const BLOG: PageInfo = {
  path: '/blog',
  title: 'Ludo Blog: Strategy, Rules, Odds and History',
  description: 'Ludo articles by the maker of Trap Ludo: which strategy really wins, how long a game takes, house rules, team rules, history, and Ludo against Parcheesi.',
  link: 'Ludo blog',
  changed: '2027-01-01',
};
export const WIN: PageInfo = {
  path: '/how-to-win-ludo',
  title: 'How to Win at Ludo: 6 Strategies Tested in Simulations',
  description: 'Which Ludo strategy works? We tested six ideas in 200,000 simulated games each. Chasing captures helps, and moving all tokens evenly loses.',
  link: 'How to win at Ludo',
  changed: '2027-01-01',
};
export const TEAM: PageInfo = {
  path: '/ludo-team-rules',
  title: 'Ludo Team Rules: How to Play 2 vs 2',
  description: 'How team Ludo works: who sits where, whether partners can capture each other, what happens when one is home, and when a team wins. Play 2 vs 2 free.',
  link: 'Ludo team rules, 2 vs 2',
  changed: '2027-01-01',
};
export const HOUSE: PageInfo = {
  path: '/ludo-house-rules',
  title: 'Ludo House Rules: 10 Variations to Try',
  description: 'Ten Ludo house rules explained: three sixes, blocks, must capture before home, two dice, quick games and hidden traps. What each one does to the game.',
  link: '10 Ludo house rules',
  changed: '2027-01-01',
};
export const PARCHEESI: PageInfo = {
  path: '/ludo-vs-parcheesi',
  title: 'Ludo vs Parcheesi vs Pachisi: What Is the Difference?',
  description: 'Ludo, Parcheesi and Pachisi compared in one table: dice, entering, captures, blocks and partners. Plus other board games like Ludo.',
  link: 'Ludo vs Parcheesi',
  changed: '2027-01-01',
};
export const HISTORY: PageInfo = {
  path: '/ludo-history',
  title: 'History of Ludo: From Pachisi to Your Phone',
  description: 'Where Ludo comes from: the Indian game Pachisi, the English patent of 1896, its relatives around the world, and what historians do not agree on.',
  link: 'History of Ludo',
  changed: '2027-01-01',
};
export const MAKING: PageInfo = {
  path: '/making-trap-ludo',
  title: 'Making Trap Ludo: What We Changed and Why',
  description: 'How a Ludo game with hidden traps was designed: why two dice became one, why fake traps went, and why the snakes and ladders were cut in half.',
  link: 'Making Trap Ludo',
  changed: '2027-01-01',
};
export const HINDI: PageInfo = {
  path: '/hi',
  title: 'लूडो गेम ऑनलाइन: दोस्तों के साथ फ्री खेलो | Trap Ludo',
  description: 'फ्री लूडो गेम, साँप-सीढ़ी और छिपे जाल के साथ। लिंक भेजकर दोस्तों के साथ खेलो, एक फ़ोन पर या बॉट के साथ। न लॉगिन, न डाउनलोड।',
  link: 'लूडो गेम (हिन्दी)',
  changed: '2027-01-01',
  lang: 'hi',
};
export const HINDI_RULES: PageInfo = {
  path: '/ludo-ke-niyam',
  title: 'लूडो के नियम: लूडो कैसे खेलते हैं, आसान हिन्दी में',
  description: 'लूडो के नियम आसान हिन्दी में: गोटी कब निकलती है, तीन 6 आने पर क्या होता है, सेफ़ खाने कौन से हैं और घर कैसे पहुँचते हैं।',
  link: 'लूडो के नियम (हिन्दी)',
  changed: '2027-01-01',
  lang: 'hi',
};
export const MARATHI: PageInfo = {
  path: '/mr',
  title: 'लुडो गेम ऑनलाईन: मित्रांसोबत फ्री खेळा | Trap Ludo',
  description: 'फ्री लुडो गेम, साप-शिडी आणि लपवलेल्या सापळ्यांसह. लिंक पाठवून मित्रांसोबत खेळा, एका फोनवर किंवा बॉटसोबत. लॉगिन नाही, डाउनलोड नाही.',
  link: 'लुडो गेम (मराठी)',
  changed: '2027-01-01',
  lang: 'mr',
};
export const GUJARATI: PageInfo = {
  path: '/gu',
  title: 'લુડો ગેમ ઓનલાઇન: મિત્રો સાથે ફ્રી રમો | Trap Ludo',
  description: 'ફ્રી લુડો ગેમ, સાપ-સીડી અને છુપાયેલી જાળ સાથે. લિંક મોકલીને મિત્રો સાથે રમો, એક ફોન પર કે બોટ સાથે. લોગિન નહીં, ડાઉનલોડ નહીં.',
  link: 'લુડો ગેમ (ગુજરાતી)',
  changed: '2027-01-01',
  lang: 'gu',
};

/** The articles of the blog, the best first. */
export const POSTS = [WIN, ODDS, HOUSE, PARCHEESI, RULES, TEAM, HISTORY, MAKING];
const WAYS = [FRIENDS, SNAKES, COMPUTER, TWO, PASS, OFFLINE];
const INDIAN = [HINDI, HINDI_RULES, MARATHI, GUJARATI];
/** Pages of plain HTML, which the app itself does not know. */
export const ARTICLES = [...WAYS, BLOG, ...POSTS, ...INDIAN];
export const PAGES = [HOME, GUIDE, DAILY, ...ARTICLES, PRIVACY];
/** The links at the foot of a page. */
export const LINKS: [string, PageInfo[]][] = [
  ['Play', [HOME, ...WAYS, DAILY]],
  ['Read', [GUIDE, ...POSTS, BLOG]],
  ['In other languages', INDIAN],
];
/** The same page in several languages. */
export const TRANSLATIONS: PageInfo[][] = [[HOME, HINDI, MARATHI, GUJARATI], [RULES, HINDI_RULES]];
