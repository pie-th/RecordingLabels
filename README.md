# Recording Labels — interface (flow 1, v2)

Prototype for the Recording Labels installation, built for an iPad Pro 11" in landscape (1194 × 834).

## Put it on GitHub Pages
1. Create a new repository on GitHub (for example `recording-labels`).
2. Upload **everything in this folder**, keeping the folders as they are (`index.html` must be at the top level, next to the `assets` folder).
3. In the repository: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, branch `main`, folder `/ (root)` → Save.
4. After a minute the site is live at `https://YOUR-USERNAME.github.io/recording-labels/`.

## Run it full screen on the iPad (best for the exhibition)
Open the link in Safari → Share → **Add to Home Screen**. Opening it from the home screen hides Safari's bars, so the page fills the whole screen at the same proportions as the Figma frames.

## Fonts (Adobe Fonts)
The Adobe Fonts web project link (`https://use.typekit.net/obq3paf.css`) is already in `index.html`, using the CSS names
"archetype", "typeka" and "arial-narrow". **Important:** in Adobe Fonts → Web Projects → this project, add your GitHub Pages
domain (e.g. `your-username.github.io`), or the fonts won't load on the site. If they ever fail, close matches take over
(Liberation Sans Narrow is included for Arial Narrow).

## What needs the internet
- Handwriting recognition (Google handwriting input service) — falls back to typing if it can't connect.
- Matching by meaning (a small language model loaded in the browser) — word rules work offline.
- three.js (3D box) and the fallback fonts load from jsdelivr.

## Where to change things
- **Stories** (title, track, record art, audio): `STORIES` in `index.html`.
- **Transcript timings** for Drifting: `drifting-transcript.js`.
- **Word families used for matching**: `FAMILIES` in `matcher.js`.
- **Record art in the row**: `REC_ART` in `index.html`.
- Test any screen directly: add `?screen=suggest&story=quiet` (or `input1`, `q1`, …) to the address. Add `&debug` to see why a story was matched.
