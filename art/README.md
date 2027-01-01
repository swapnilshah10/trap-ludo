# Art studio

Models and lighting of the board, its tiles, the snake heads and the trap jaws. Chrome path-traces them on the GPU and writes `web/public/art/*.webp`.

    npm install
    CHROME="/path/to/Google Chrome" node make.mjs 1            # all pictures that the game uses
    CHROME=... node make.mjs 0.4 jaw,snake /tmp/try             # a quick look at some of them

- `carve.js`: the facets, eyes, mouths and materials of the heads.
- `main.js`: standing pieces, tokens, dice, trap jaws, tiles and boards.
- The game draws its animals and dice as vectors now. Jobs `head`, `piece`, `token` and `die` still work, but only when named.
- `lib.js`: studio light, camera and path tracer.

Keep the versions in `package.json`: newer path tracers have no WebGL version. Clearcoat renders black on Apple GPUs, so the lacquer uses low roughness.
