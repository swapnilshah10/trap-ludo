# Design direction

**Idea:** the game looks like an old Indian matchbox label: flat spot-colour printing, thick ink outlines, slightly off-register colour, a decorative border, hand-cut lettering. It must not look like a generic app or a casino Ludo clone. No purple gradients, glass cards, neon, glossy 3D tokens, coins or gems.

- Paper `#F3E4C3`, ink `#1F1A17`, night `#16324A`. Light theme only.
- Seats (colour + shape, never colour alone): 0 vermilion `#D43D2A` sun, 1 teal `#12807A` fish, 2 marigold `#EDA41C` elephant, 3 indigo `#3B4BA3` peacock feather.
- Display font: `Rozha One`. Text font: `Mukta`. Both cover Devanagari for the later Hindi version. Self-hosted through @fontsource.
- Snakes are characters: patterned bodies, a face, a tongue. Ladders are bamboo tied with rope.
- Markers look the same whether real or fake: a small covered pit with a flag in the owner's colour. Only the owner sees a tooth mark on the real one.
- The trap reveal is the hero moment: the board dims, the pit snaps open, the owner's emblem laughs, the token flies home. 1.6 s, skippable with a tap.
- Motion: 120-250 ms for UI, about 110 ms per cell for tokens. Respect `prefers-reduced-motion`.

**Mobile first:** design at 360x640 portrait with no scrolling during play. Board is full width, dice and roll button sit in thumb reach. Then widen to landscape and desktop. Touch targets at least 44 px. Popovers stay inside the viewport. Use `dvh` and safe-area insets. Text contrast at least 4.5:1.

**Copy:** plain, short, a little cheeky. English only in v1.
