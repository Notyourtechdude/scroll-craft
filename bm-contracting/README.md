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

## Pass 05: cloud and mist

Off switch: `?pass05=0` (or `PASS.mist` in `src/config.js`). It matches the Pass 04 build pixel for pixel at 11 scroll stops and 4 moments of the dive. `?mist=full`, `?mist=light` and `?mist=off` fix the quality by hand.

**Where the camera meets it.** The opening dive starts about 185 m up and falls through a cloud deck between 74 and 134 m, before the building appears. After the rain, mist gathers round the block from 69% of the scroll, is thickest near 71%, and burns off by 77% as the new paint appears. Only one is ever active; everywhere else the effect is switched off.

- `src/mist.js`: each is a box of air. A ray per pixel walks through it, adds up light, strides over empty air, stops at the first solid thing, and stops early once nothing behind can be seen.
- Large shapes come from one tiling 3D noise and finer noise eats the edges. One wind moves both. The wind in the mist stops for reduced motion, and the dive is skipped there.
- No frame is reused from the one before, so there is nothing to ghost after a fast turn or a cut.

**Budget.** Full: half-size picture, 40 steps. Light: a third size, 22 steps; phones start here. If frames stay slower than 45 ms it steps down to light, then fades out for the rest of the visit.

**This is an approximation.** Light bouncing inside the cloud is a brightness term, and shadows between puffs use two or three samples.

**Review.** With `npx vite preview --port 4180` running: `npm run check:pass05` (or `PART=march|path|labels|cost`; run cost alone). `scripts/pass05-rollback.mjs` compares with an older build. Results are in `review/pass05/`; the before and after sheet is `cloud-and-mist.jpg`.

**Known limits.** On a software renderer a misty frame takes about 37 to 45% longer on light and 91 to 126% longer on full; speed on a real graphics card is not measured. See-through things such as rain, dust and light beams are veiled as if they stood at the solid surface behind them.

## Pass 06: motion blur and finish

Off switch: `?pass06=0` (or `PASS.blur` and `PASS.grade` in `src/config.js`; `?blur=0` and `?grade=0` switch one each). With both off, the 3D picture matches the Pass 05 build pixel for pixel at 11 scroll stops, 4 moments of the dive and 4 fast scrolls.

**Motion blur** (`src/blur.js`). Each pixel's depth gives its place in the world, and last frame's camera says where that place was on screen. The suspended cradles are drawn with their own movement.

- Length is speed times a fixed 1/120 s shutter, so 30 and 60 frames a second look alike. The longest streak is 3.5% of the picture's height.
- The block, its cradles and the villa are held to 0.25%, so they stay readable while the town and ground streak.
- A nearer thing that did not sweep across a pixel is kept out of its streak, which prevents halos. No older picture is reused, so there are no trails.
- A jump, resize, new view or paused tab gives one sharp frame. Blur never runs when the page is still, during the landing shake, or for reduced motion.
- If blurred frames stay slower than 45 ms, blur turns off for the rest of the visit.
- Left out because their movement is not known per pixel: the membrane rolls are kept sharp; rain, dust, ropes and light beams follow whatever is behind them.

**Finish.** Light, then blur, bloom, grade, one tone curve and one display conversion, in that order. The grade removes the colour fringes and gives deep shadows back 35% of what the tone curve takes. Greys stay neutral, and house white, navy and red are unchanged. `?stage=raw`, `?stage=tone` and `?stage=grade` show each step. The "Sound" button has a more solid plate, because the building used to show through it.

**Cost.** Nothing when still; 21 to 26% more per frame while moving, on a software renderer. Speed on a real graphics chip has not been measured.

**Review.** With `npx vite preview --port 4180` running: `npm run check:pass06` (or `PART=chain|blur|sweep|labels|cost`; run cost alone). `scripts/pass06-rollback.mjs` compares with an older build. Results are in `review/pass06/`; the sheet is `motion-and-finish.jpg`.

## Readable text

Every visible line is checked against what is really behind it at 31 scroll stops on desktop, tablet and phone. The limit is WCAG AA contrast: 4.5, or 3 for large type. All 3,169 readings pass. On desktop and phone, 74 of 2,076 failed before.

The pale wash now reaches past the text, small red headings are a slightly deeper red, map labels have dark plates, and the counters hide at the contact card on tablets, where they covered the legal name. Lines that are still fading in or out are not measured.

`npm run check:text` with `npx vite preview --port 4180` running (`DEVICE=desktop|tablet|phone`, `HALF=1|2` for parts). Results and a before and after sheet are in `review/text/`.
