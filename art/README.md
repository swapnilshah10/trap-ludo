# Art studio

Models and lighting of the pieces. Chrome path-traces them on the GPU and writes `web/public/art/*.webp`.

    npm install
    CHROME="/path/to/Google Chrome" node make.mjs 1            # everything, about 7 minutes
    CHROME=... node make.mjs 0.4 token,head-0-calm /tmp/try    # a quick look at some of them

- `carve.js`: the facets, eyes, mouths and materials of the heads. The outlines are also in `web/src/board/Emblem.tsx`; change both.
- `main.js`: standing pieces, tokens, dice, trap jaws, tiles and boards.
- `lib.js`: studio light, camera and path tracer.

Keep the versions in `package.json`: newer path tracers have no WebGL version. Clearcoat renders black on Apple GPUs, so the lacquer uses low roughness.
