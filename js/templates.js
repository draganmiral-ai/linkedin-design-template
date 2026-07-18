/* LinkedIn Kit Studio — template registry.
 *
 * The kit lives verbatim in system.html. This module fetches it, pulls out the
 * nine true-size (1080×1080) artboards by their stable ids, and builds a
 * grouped registry. Every artboard renders standalone because each carries its
 * default palette as inline CSS custom properties; the Studio's palette control
 * simply overwrites those seven props (--bg/--ghost/--ink/--accent/--gold/
 * --sub/--emph). The designs themselves are never restyled.
 */

// Palettes and per-artboard defaults, copied verbatim from the kit's own
// component script (the single source of truth for colour-ways).
export const PALETTES = {
  Blush:    { bg:'#f6e6e0', ghost:'#ecd2ca', ink:'#1c1a19', accent:'#6d1420', gold:'#c1913a', sub:'#6d1420', emph:'#6d1420' },
  Blush2:   { bg:'#f9ede9', ghost:'#f0d9d1', ink:'#1c1a19', accent:'#6d1420', gold:'#c79b4a', sub:'#8a4a3f', emph:'#6d1420' },
  Rose:     { bg:'#f4dcd5', ghost:'#e9c6bd', ink:'#26161a', accent:'#7a1f2b', gold:'#bf8f43', sub:'#7a1f2b', emph:'#7a1f2b' },
  Sand:     { bg:'#f1e6d6', ghost:'#e6d5bf', ink:'#27211d', accent:'#6d1420', gold:'#b98a4f', sub:'#8a5a48', emph:'#6d1420' },
  Burgundy: { bg:'#5c1626', ghost:'#6e2131', ink:'#f1e6d6', accent:'#c9a267', gold:'#c9a267', sub:'#d8b9a8', emph:'#c9a267' },
};
export const PALETTE_NAMES = Object.keys(PALETTES);

const DEFAULT_PALETTE = {
  'car-1': 'Blush', 'car-2': 'Rose', 'car-3': 'Burgundy', 'car-4': 'Rose', 'car-5': 'Blush',
  'post-text': 'Blush', 'post-photo': 'Sand', 'post-quote': 'Rose', 'post-mh': 'Burgundy',
};

const SINGLES = [
  { id: 'post-text',  code: '02', name: 'Text Post' },
  { id: 'post-photo', code: '03', name: 'Photo Announcement' },
  { id: 'post-quote', code: '04', name: 'Quote Card' },
  { id: 'post-mh',    code: '05', name: 'Milestone / Hiring', variant: ['Hiring', 'Milestone'] },
];

const CAROUSEL_SLIDES = ['car-1', 'car-2', 'car-3', 'car-4', 'car-5'];

export const CATEGORIES = [
  { key: 'carousel', label: 'Carousel · 1080 × 1080', desc: '5 slides · palette per slide' },
  { key: 'post', label: 'Square posts · 1080 × 1080', desc: 'Text · photo · quote · milestone' },
];

export async function loadLibrary() {
  const res = await fetch('system.html');
  if (!res.ok) throw new Error('Could not load system.html (' + res.status + ')');
  const doc = new DOMParser().parseFromString(await res.text(), 'text/html');

  const board = id => {
    const el = doc.getElementById(id);
    if (!el) throw new Error('missing artboard #' + id);
    return el.outerHTML;
  };

  const group = {
    id: 'carousel', code: '01', name: 'Carousel', category: 'carousel',
    w: 1080, h: 1080,
    pages: CAROUSEL_SLIDES.map((id, i) => ({
      id, name: 'Slide ' + (i + 1), w: 1080, h: 1080,
      html: board(id), palette: DEFAULT_PALETTE[id],
    })),
  };

  const singles = SINGLES.map(s => ({
    id: s.id, code: s.code, name: s.name, category: 'post',
    w: 1080, h: 1080, html: board(s.id),
    palette: DEFAULT_PALETTE[s.id], variant: s.variant || null,
  }));

  return { singles, groups: [group], profileItems: [], categories: CATEGORIES };
}

/* Applied in both the live stage and the export clone so preview and PNG match. */
export function applyPalette(boardEl, name) {
  const c = PALETTES[name] || PALETTES.Blush;
  for (const k in c) boardEl.style.setProperty('--' + k, c[k]);
}

export function applyVariant(boardEl, variant) {
  if (boardEl.id !== 'post-mh') return;
  const hiring = boardEl.querySelector('[data-block="hiring"]');
  const milestone = boardEl.querySelector('[data-block="milestone"]');
  const isHiring = variant !== 'Milestone';
  if (hiring) hiring.style.display = isHiring ? 'grid' : 'none';
  if (milestone) milestone.style.display = isHiring ? 'none' : 'block';
  const eyebrow = boardEl.querySelector('div[style*="letter-spacing: 0.3em"]');
  if (eyebrow) eyebrow.textContent = isHiring ? "We're hiring" : 'Milestone';
}
