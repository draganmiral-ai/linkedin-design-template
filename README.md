# LinkedIn Kit · Studio

A fully static editor + exporter for the "Dragan Andrić · Post System" LinkedIn
template kit. No backend, no build step, no external requests — fonts and
libraries are vendored into the repo.

## What's here

| Path | Purpose |
|---|---|
| `index.html` | The Studio — template picker, colour-way + variant controls, live text editing, photo upload, PNG/ZIP/PDF export |
| `system.html` | The original kit document, verbatim (all nine artboards, palette dropdowns, Hiring/Milestone toggle) |
| `fonts/` + `css/fonts.css` | Archivo + Bodoni Moda — self-hosted woff2 |
| `js/templates.js` | Pulls the nine 1080×1080 artboards out of `system.html` by id; holds the 5 palettes and per-artboard defaults |
| `js/app.js` | Editor state, live preview, palette/variant, image framing, export pipeline |
| `vendor/` | html-to-image 1.11.13 · JSZip 3.10.1 · jsPDF 2.5.2 (pinned, self-hosted) |

## The templates

All nine artboards are square, 1080×1080:

- **01 · Carousel** — 5 slides; each slide has its own colour-way.
- **02 · Text Post** · **03 · Photo Announcement** · **04 · Quote Card** ·
  **05 · Milestone / Hiring** (with a Hiring ↔ Milestone variant switch).

Five colour-ways (Blush, Blush 2, Rose, Sand, Burgundy) are applied as CSS
custom properties, exactly as the original kit does it.

## Run locally

Any static file server works (`fetch('system.html')` rules out `file://`):

```sh
cd linkedin-design-template
python3 -m http.server 8614
# open http://127.0.0.1:8614/
```

## Export details

- PNGs render at 2× then downsample to exactly 1080×1080.
- Fonts are embedded into the render by html-to-image — exports are
  pixel-identical to the preview, no substitution.
- Carousel: per-slide PNG, all-slides ZIP (numbered in order), and a multi-page
  PDF (JPEG-encoded pages to stay shareable; the PNGs are the post-ready assets).
- Colour-way, variant and text edits autosave to `localStorage`; uploaded
  photos live for the session.

## GitHub settings to confirm (once)

1. **Settings → Pages → Build and deployment → Source: “GitHub Actions”.**
   The workflow in `.github/workflows/pages.yml` publishes the repo root on
   every push to `main`.
2. All asset paths are relative, so the site works from the
   `username.github.io/repo/` subpath. Nothing else to configure.
