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

## Pass 03: moving light

Off switch: `?pass03=0` (or `PASS.light` in `src/config.js`). It matches the Pass 02 build pixel for pixel at 11 scroll stops.

**Which branch, and why.** Nothing in the scene is displaced water. The only liquid is a thin film of rain on the roof, and waves in it would be false. The buildings are rigid, so the light moves: one tall light card, never seen itself, sweeps the columns, the wet roof and the repainted facade. No wave shader, foam or water depth was added.

- `src/lightcard.js`: where the card is. It depends on scroll position only, so it stops and reverses with the reader. It is off when reduced motion is requested.
- `src/materials.js`: the reflected ray meets the card's plane, blurred by the same roughness as Pass 02, plus the soft light such a card adds. The block and the villa can stand in its way. Nothing is read back from the screen, so there is no feedback and no gap at the screen edge.
- **Shimmer:** reflections are averaged over the pixel they cover, and raindrop rings fade out when they get about as thin as a pixel.

**Review.** With `npx vite preview --port 4180` running: `npm run check:pass03` (or `PART=shimmer|angles|cost`; run cost alone). `scripts/pass03-rollback.mjs` compares with an older build. Results are in `review/pass03/`.

**Known limits.** Frame cost was measured on a software renderer: compare the columns, they are not GPU speeds. The scene has no edge smoothing, so bright reflections still step along outlines. On a very small picture (320 pixels wide) the wet roof shimmers over twice as much as on a laptop.

## Pass 04: distance haze

Off switch: `?pass04=0` (or `PASS.air` in `src/config.js`). It matches the Pass 03 build pixel for pixel at 11 scroll stops.

**Which branch, and why.** The scene is outdoors, with ridges a few hundred metres away, so this is haze in open air, not a studio backdrop.

**What was wrong.** The old fog faded everything to one hand-picked colour in every direction. The sky has a glow round the sun; the fog did not, so hills towards the sun never matched the sky behind them.

- `src/air.js`: one function gives the clear sky's colour in any direction. The sky, the haze and the reflections in glass and water all use it, so they agree on where the sun is.
- It replaces the old fog in every material, so nothing is fogged twice. The sky itself is unchanged.
- The first 60 metres stay almost clear. Haze thins with height, dims blue a little faster in clear daylight, and is half again as thick in rain.

**This is an approximation.** Light lost with distance follows one exponential law, and the light gained takes the sky's colour. It does not simulate light bouncing through air, and it casts no shadows or shafts in the haze.

**Review.** With `npx vite preview --port 4180` running: `npm run check:pass04` (or `PART=look|labels|cost`; run cost alone). `scripts/pass04-rollback.mjs` compares with an older build. Results are in `review/pass04/`; the before and after sheet is `distance-haze.jpg`.

**Known limits.** On a software renderer a frame takes 5 to 9% longer; speed on a real graphics card is not measured. Clouds sit in the sky only, so a hill in front of a bright cloud keeps a soft edge. Some small text, mostly the red headings over daylight scenes, was already below the 4.5 contrast guideline before this pass and still is.
