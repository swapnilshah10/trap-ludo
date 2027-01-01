# GEO analysis: Trap Ludo in AI search

1 January 2027. "Live" is what the site serves today (`5a6802d`). "Ready" is the built version in this repository, which is not deployed yet.

Google's position is that AI search is still SEO: pages must be indexed, useful and original. It says that `llms.txt`, cutting text into chunks and bought mentions do not help. Source: developers.google.com/search/docs/fundamentals/ai-optimization-guide

## Score
A checklist judged by hand, not a forecast of citations.

| Part | Weight | Live | Ready |
|---|---|---|---|
| Citability | 25 | 0 | 24 |
| Structure | 20 | 0 | 20 |
| Pictures and media | 15 | 3 | 14 |
| Authority and brand | 20 | 1 | 8 |
| Technical access | 20 | 6 | 20 |
| **Total** | 100 | **10** | **86** |

The rest cannot be built into the site. About 10 points are mentions by other people, and about 4 are a named author and real player results in place of simulations.

## Platforms
Not measured; there is no tool for it here. Readiness only.

| Platform | State |
|---|---|
| Google AI Overviews and AI Mode | Needs the deploy and indexing first |
| ChatGPT, Claude, Perplexity search | Live pages look empty to robots that run no scripts. Ready pages have all their text in the HTML |
| Bing Copilot | The IndexNow key is ready, nothing sent yet |

## Robots
Each name was tried on the live site on 1 January 2027, as a user agent from an ordinary address. All got 200. Cloudflare could still treat the real robots differently, which only its own logs show. `robots.txt` blocks nobody.

| Robot | What its access decides |
|---|---|
| Googlebot | Google Search, AI Overviews, AI Mode |
| OAI-SearchBot | Citations in ChatGPT Search |
| Claude-SearchBot | Citations in Claude's search |
| PerplexityBot | Perplexity |
| bingbot | Bing and Copilot |
| Applebot | Siri, Spotlight, Safari |
| GPTBot, ClaudeBot, CCBot | Training only |
| ChatGPT-User, Claude-User, Perplexity-User | Page fetched because a person asked |

Google-Extended and Applebot-Extended are only names in `robots.txt` and are not blocked. Training is allowed; the owner can change that without losing search.

## Text that can be quoted
- `/ludo-odds` is original data. A search on 1 January 2027 found no reliable figure for the length of a Ludo game or the advantage of going first. The page answers both from 200,000 simulated games for each case, with method and limits. Run it again with `cargo run --release -p bot --bin classic`. A second program in Python agreed for random moves: 174.5 and 391.5 rolls against 175 and 391.
- `/how-to-win-ludo` compares six strategies, 200,000 simulated games each. Only the simulator in this repository has produced these numbers; the Python check did not cover strategies.
- The blog (`/blog`) has eight articles. History and Parcheesi name their sources and say where sources disagree.
- `/hi`, `/ludo-ke-niyam`, `/mr` and `/gu` answer searches in Hindi, Marathi and Gujarati. No native speaker has read them yet.
- A 13 second clip of a real game shows a trap going off.
- `/ludo-rules` has a comparison table and answers to the usual arguments.
- `/ludo-vs-computer` gives measured win rates of the bots.
- The start page opens its text with "Trap Ludo is a free online board game for 2 to 4 players".
- The new pages show the maker and the date of the last change.

## Structured data
VideoGame and WebSite on the start page, Article on the text pages, WebPage elsewhere, and breadcrumbs. No FAQ markup and no ratings, because there are no ratings.

## llms.txt
Ready. It costs nothing, but no large provider has confirmed using it, and Google ignores it.

## Mentions
A search for "Trap Ludo" found no page about it. Nothing on Reddit, YouTube or Wikipedia showed up in that search.

## What matters most now
1. Deploy, then submit the sitemap and IndexNow.
2. Link to the game from silentkillerop.me, Atom Reaction, Dice Chess and Ultimate Tic Tac Toe.
3. A short YouTube video of a game with a trap going off. In a study by Ahrefs (December 2025) YouTube mentions went along with AI visibility more than links did. That is a correlation.
4. Post the numbers of `/ludo-odds` where people discuss board games, openly as the maker.
5. A named author with a link to a profile, if the owner wants the name on the site.
