# Forty kites — release page

A one-page release site for **Forty kites**, an animated short (sample release for a fictional studio, Nimbus Studio).

The first screen is the film's key art printed on a stage curtain that sways slowly. **Learn more** parts the curtains like a theatre, revealing the trailer stage, with the film's details, story, links and credits below.

## What it does

- **Fabric curtain** drawn with WebGL: folds, light and shadow, a slow sway, and a seam down the middle.
- **Curtain peek**: hovering or tabbing to *Learn more* parts the curtains slightly as a hint.
- **Curtain call**: *Learn more* draws the curtains to the sides; they fade away and the stage takes the screen. *Back* (or Esc) closes them again.
- **Trailer**: a big Play button in the middle of the stage. With a YouTube ID set, the trailer starts by itself once the curtains open, like a cinema.
- **Details**: runtime, language, subtitles and premiere in labelled columns, the story, platform links and credits.
- Smooth scrolling (Lenis) and sections that fade up as they come into view (GSAP).
- Works on phones and laptops, keyboard and screen readers. Respects *reduced motion*. Falls back to a flat image where WebGL isn't available.

## Design rules

- Four font sizes only: the title, 24px, 16px and 13px.
- Colours taken from the two images, split 60 / 30 / 10: dusk lavender (details), Jaipur pink (credits), kite yellow (main actions).
- Text left-aligned, except the centred title on the curtain.

## Run it

```bash
npm install
npm run dev
```

Build for hosting:

```bash
npm run build
```

Then upload the `dist` folder to any static host (Netlify, Vercel).

**GitHub Pages**: the included workflow (`.github/workflows/deploy.yml`) builds and publishes the site on every push to `main`. Turn it on once under *Settings → Pages → Source: GitHub Actions*.

## Change the release

Everything about the film is in the `film` object at the top of `src/App.jsx`: title, premiere date, facts, story, trailer ID, links and credits. Paste a YouTube video ID into `trailerId` to enable the trailer.

The two images are `public/hero.jpg` (the curtain) and `public/poster.jpg` (the stage), each with a 960px version. Phones and other tall screens use the portrait versions, `public/hero-tall.jpg` and `public/poster-tall.jpg`.

## Files

| File | What it does |
|---|---|
| `src/App.jsx` | The page: film details, curtain open and close, trailer, details and credits |
| `src/components/Curtain.jsx` | The WebGL fabric curtain (shader, sway, opening, peek) |
| `src/index.css` | Colours, the four font sizes, and all layout |

## Built with

React, Vite, GSAP, Lenis, WebGL. Fonts: Baloo 2 and Instrument Sans (self-hosted via Fontsource).
