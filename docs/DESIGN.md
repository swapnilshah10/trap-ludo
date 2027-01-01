# Design direction

**Idea:** a bright, modern toy table. Chunky vinyl-toy animals play tricks on each other on a clean white board. Soft, rounded, tactile, funny. Think of a premium designer toy in daylight.

It replaces the first "matchbox label" look. Nothing of that may remain: no paper texture or cream background, ornamental borders, sun-ray patterns, moustaches, forehead marks, slab-serif poster lettering, misprinted colour or folk motifs. Also avoid: casino style, coins, gems, gradients in purple and pink, glass cards, neon, emoji as icons, and generic app templates.

## Cast (seat, colour, silhouette)
The outline alone must tell them apart at 20 px, without colour.
- 0 **Fox**, coral `#F2503F`: two tall pointed ears, white cheeks, sly half-smile.
- 1 **Frog**, green `#12A06E`: two eyes bulging on top, very wide mouth.
- 2 **Bear**, honey `#FFB51F`: two round ears, big snout, sleepy lids.
- 3 **Bunny**, blue `#2E77F0`: two long ears, one folded, front teeth.

Simple geometric heads, large expressive eyes, few details, no outline or a thin one in a darker shade of the same colour, one soft highlight. Moods: calm, laugh (evil little giggle), sad. The same head is used for avatar, token and trap scene.

## Colour
- Background `#EAF1FA`, surface and board `#FFFFFF`, soft lines `#D5DFEE`, ink `#1D2545`, quiet text `#56607F`.
- Action `#5B45E0` with white text: used only for the one next action. No player has this colour.
- Yards use pale tints of the seat colours. Snakes are teal-grey and friendly, ladders warm wood.
- Text contrast at least 4.5:1. Dark ink on honey, never white.

## Type
`Fredoka` 600 for titles, buttons and numbers. `Figtree` for everything else. Self-hosted.

## Shape, depth, motion
- Radii 12, 18 and 28 px. One light source from above. Buttons, dice and tokens have a solid lower edge 4 px deep in a darker shade and sink when pressed. Cards have one soft wide shadow. No other effects.
- Springy but quick: UI 140-240 ms, tokens hop about 110 ms per cell with a small squash on landing. Characters blink or react only when something happens. Respect `prefers-reduced-motion`.

## Board
Light and easy to read in 5 seconds. Order of attention: movable token, other tokens, slides, cells. One ladder and one snake per side, never crossing. Unused sides stay blank.
A trap is never drawn on the board, not even for its owner. Only the cell being chosen is marked while hiding, and the trap scene shows it when it fires. One die with a Roll button and an Auto roll switch next to it; a forced move plays itself. Up to 4 tokens stand in a 2x2 yard, and all stay readable at 360 px.
The trap scene is the hero moment: the board dims, jaws snap open, the trap's owner pops up giggling, the token flies home. 1.6 s, skippable.

**Mobile first:** 360x640 portrait without scrolling during play, then landscape and desktop. Touch targets at least 44 px, safe-area insets, `dvh`.

**Copy:** plain, short, a little cheeky, no regional references. The tutorial rival is called Milo.

## Dark theme
The same toy table with the evening lamp on: deep blue, calm, never pure black, no neon and no glow. The toys keep their colours and are the brightest things in the room.

- Setting: **Auto** (follows the phone, the default), **Light**, **Dark**. It applies at once, without a reload or a flash of the other theme at start, and is remembered. `data-theme="light|dark"` on `<html>` always holds the theme in use, and `color-scheme` and the browser bar colour follow it.
- Colours by role, not by look. A component never asks which theme is on and has no fixed colour, except for the characters and other art that looks the same in both themes.

| Role | Light | Dark |
|---|---|---|
| `--bg` page | `#eaf1fa` | `#12172b` |
| `--surface` cards, board, buttons | `#ffffff` | `#1c2340` |
| `--raised` track cells, fields, dialogs on a card | `#edf1f9` | `#28315a` |
| `--text` | `#1d2545` | `#eef2ff` |
| `--quiet` | `#56607f` | `#a9b4d6` |
| `--action` with white text | `#5b45e0` | `#6a55ea` |
| `--link` and focus ring | `#4231b0` | `#b3a8ff` |
| seats 0-3, large areas and marks | as now | `#ff6a58` `#2cc48c` `#ffc145` `#5c98ff` |

- `--ink` stays the dark ink used inside art and on bright colours in both themes; text uses `--text`.
- In the dark, surfaces show depth by being lighter, plus a darker solid lower edge. Soft wide shadows nearly vanish.
- Yards are dark tints of the seat colours. Characters keep their colours and get a thin light rim where they would melt into the background, such as the frog, the bunny and dark noses, trap jaws and outlines.
- White dice stay white, slightly dimmed. Home column and start cells stay clearly coloured.
- The share picture always uses the light look.
- Contrast in both themes: text 4.5:1, icons, borders of fields and board marks that carry meaning 3:1.
