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

## Pass 02: materials

Off switch: `?pass02=0` (or `PASS.material` in `src/config.js`). It matches the previous commit pixel for pixel at 11 scroll stops.

**What the pipeline was.** Every surface shared one diffuse formula plus a fixed sheen, so steel, rubber and paint differed by colour only. Tone mapping and the sRGB conversion happen once, in `OutputPass`; that has not changed.

**What it is now.** `src/materials.js` gives each surface a roughness, a metalness, a micro-surface layer and a wear flag. Reflections use GGX with an analytic sky and ground, and the block hides the sky from what stands beneath it. The paint cradle is rebuilt from tubes, galvanised steel, powder coat and rubber.

- **Packed map:** 256 x 256, 4 layers, data and not colour. R, G slope; B roughness offset; A cavity or fibre direction. Heights are in metres, so slopes are to scale.
- **Wear:** only on tops of hand rails, rail ends, clamps and base plates.
- **Artwork:** logo files untouched. Paint colours keep the same base colour; the clear reflection on top makes them look slightly lighter at some angles.

**Review.** `npx vite --port 4181`, then `/studio.html?view=hero|swatches|rough&light=-55|0|55`. The studio is not part of the build. `npm run check:pass02`, `review:materials`, `review:cost02` (this one needs `npx vite preview --port 4180`). Results are in `review/pass02/`.

**Known limits.** The sky reflection is a formula, not a picture of the scene: windows do not mirror the town or the hills. The studio strip matches the reference in width (within 6%, roughness 0.1 to 0.7) but its peak is up to about 25% dim on rough surfaces; the strip light exists only in the studio.
