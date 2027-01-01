# Design direction

**Idea:** a well-made board game on a table, photographed in a studio. Carved, lacquered pieces with brass inlay, a wooden board, steel traps. Calm screens around it. Grown-up, never cute.

The pieces, tokens, dice, board, snake heads and trap jaws are path-traced 3D models (`web/public/art`, names in `web/src/board/renders.ts`). Heads are 1024 px and boards 2160 px, which is the full height of a 4K screen. Everything else is vector. The studio with the models is in `art/`; see its README.

It replaces the "toy table" and the "matchbox label" looks. Avoid: googly eyes, blushing cheeks, bubble letters, rubbery shine, bouncing, folk ornaments, casino style, purple, neon, glass cards, emoji as icons.

## Cast (seat, colour, silhouette)
The outline alone must tell them apart at 20 px, without colour.
- 0 **Fox**, red lacquer: two tall pointed ears, ivory cheeks.
- 1 **Frog**, green: two raised eyes, very wide mouth.
- 2 **Bear**, amber with black inlay: two small ears, short snout.
- 3 **Bunny**, blue: two long ears.

Few large facets with slightly broken edges, slit eyes in brass. Moods: calm, laugh, sad; only eyes and mouth change. The head is the avatar, the whole piece stands on the home screen and the share picture, and the token is a medal with the crest.

## Colour
- All roles and values are in `web/src/styles/tokens.css`. Cool grey page, white cards, ink text.
- Action is deep petrol with white text: used only for the one next action. No player has this colour. Red is for danger and for the nudge.
- Text contrast at least 4.5:1. Dark ink on amber, never white.

## Type
`Bricolage Grotesque` 700 for titles, buttons and numbers. `Figtree` for everything else. Self-hosted.

## Shape, depth, motion
- Radii 7, 10 and 16 px. Buttons have a 2 px lower edge and sink when pressed. Light comes from the upper left, in the models and in drawn shadows.
- Quick and without bounce: UI 140-240 ms, tokens about 110 ms per cell. Respect `prefers-reduced-motion`.
- **Nudge:** a player who has not acted for 10 s sees "Your turn" in red for 1 s, once per step.

## Board
Light and easy to read in 5 seconds. Order of attention: movable token, other tokens, slides, cells. One ladder and one snake per side, never crossing. Unused sides stay blank.
A trap is never drawn on the board, not even for its owner. Only the cell being chosen is marked while hiding, and the trap scene shows it when it fires. One die with a Roll button and an Auto roll switch next to it; a forced move plays itself. Up to 4 tokens stand in a 2x2 yard, and all stay readable at 360 px.
The trap scene is the hero moment: the board dims, jaws snap open, the trap's owner appears in them, the token flies home. 1.6 s, skippable.

**Mobile first:** 360x640 portrait without scrolling during play, then landscape and desktop. Touch targets at least 44 px, safe-area insets, `dvh`.

**Copy:** plain, short, dry humour, no regional references. The tutorial rival is called Milo.

## Dark theme
The same table in the evening: a walnut board with slate tiles on a near-black blue page. No neon and no glow.

- Setting: **Auto** (follows the phone, the default), **Light**, **Dark**. It applies at once, without a reload or a flash of the other theme at start, and is remembered. `data-theme="light|dark"` on `<html>` always holds the theme in use, and `color-scheme` and the browser bar colour follow it.
- Colours by role, not by look. A component never asks which theme is on and has no fixed colour, except for the characters and other art that looks the same in both themes.

- `--ink` stays the dark ink used inside art and on bright colours in both themes; text uses `--text`.
- In the dark, surfaces show depth by being lighter, plus a darker solid lower edge. Soft wide shadows nearly vanish.
- Yards are dark tints of the seat colours. The rendered pieces are the same in both themes.
- The share picture always uses the light look.
- Contrast in both themes: text 4.5:1, icons, borders of fields and board marks that carry meaning 3:1.
