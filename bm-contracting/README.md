# Al Sanad Althahabi Building Maintenance: scroll-driven 3D site

One continuous WebGL world, with scroll as the timeline. A tired apartment block and villa are inspected,
strengthened, injected, waterproofed, painted and re-tiled as you scroll, ending on the six emirates served
and the contact card. (The folder is still called `bm-contracting`, from the project this grew out of.)

## Run

    npm install
    npm run dev            # http://localhost:5173
    npm run build          # static site in dist/
    npm run build:single   # one self-contained HTML file in dist-single/

`/?p=0.5` opens any moment (0 to 1). `/?introT=2.4` freezes the intro.

## Where things are

- `src/content.js`: all copy and company details. Everything stated comes from the supplied company profile.
- `src/world.js`: the buildings, repairs, town and rain. `src/rig.js`: camera path. `src/env.js`: time of day.
- `src/heightfield.js`, `src/terrain.js`: the landscape (Pass 01).
- `src/assets/logo-original.png`: the supplied logo, untouched. It is small; replace it with a vector original.
- The counters at the bottom count repaired items in the 3D scene. They are not company statistics.
- The six lights in the coverage chapter are evenly spaced, south-west to north-east. They are not a map.

## Pass 01: terrain silhouette

Erosion-*inspired* shaping, not an erosion simulation. A deterministic height field sets broad ridges and an open
valley, adds domain-warped ridged noise above the valley, then carves gullies along flow-routing lines, masked by
elevation and steepness. All tiles read one shared grid, so borders and normals match. Fine detail is in a tiling map.

- Undo it: `/?pass01=0` (or set `terrain: false` in `src/config.js`)
- Review views: `/?grey=1` flat silhouette, `/?grey=2` clay
- `npm run check:pass01`: repeatability, borders, gullies, protected plot, camera clearance
- `npm run review:seams` and `npm run review:cost`: need `npx vite preview --port 4180` and Playwright
- Results: `review/pass01/`
