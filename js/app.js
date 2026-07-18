/* LinkedIn Kit Studio — editor + export.
 *
 * Structurally the same engine as the Moon Confessions studio: a selected
 * artboard is cloned at true size (1080×1080) into the stage, scaled to fit;
 * text leaves become editable fields and the photo zone accepts an upload with
 * position/scale. This kit adds two controls the design system drives at
 * runtime — a colour-way palette (per slide on the carousel) and a
 * Hiring/Milestone variant — both re-applied on every render so preview and
 * export stay identical.
 */
import { loadLibrary, applyPalette, applyVariant, PALETTE_NAMES } from './templates.js';

const $ = (sel, root) => (root || document).querySelector(sel);

const state = {
  lib: null,
  item: null,        // selected single OR page of the carousel
  group: null,       // the carousel group (null for singles)
  pageIndex: 0,
  edits: {},         // artboardId -> { texts, images, palette, variant }
  activeZone: null,
};

const STORAGE_KEY = 'li-studio-edits-v2';  // v2: text-field indices changed (nested inline leaves dropped)

/* ---------------- edits store ---------------- */

function editsFor(id) {
  if (!state.edits[id]) state.edits[id] = { texts: {}, images: {}, palette: null, variant: null };
  return state.edits[id];
}

function defaultsFor(item) {
  const e = editsFor(item.id);
  if (e.palette == null) e.palette = item.palette || 'Blush';
  if (e.variant == null && item.variant) e.variant = item.variant[0];
  return e;
}

function persist() {
  try {
    const slim = {};
    for (const [id, e] of Object.entries(state.edits)) {
      const keep = {};
      if (Object.keys(e.texts).length) keep.texts = e.texts;
      if (e.palette) keep.palette = e.palette;
      if (e.variant) keep.variant = e.variant;
      if (Object.keys(keep).length) slim[id] = keep;   // images are session-only (data URLs are large)
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(slim));
  } catch (_) { /* quota — session only is fine */ }
}

function restore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    for (const [id, e] of Object.entries(JSON.parse(raw))) {
      state.edits[id] = { texts: e.texts || {}, images: {}, palette: e.palette || null, variant: e.variant || null };
    }
  } catch (_) { /* ignore corrupt state */ }
}

/* ---------------- artboard anatomy ---------------- */

const MEDIA_LABEL = /drop your photo|original photo|\[\s*photo/i;
const INLINE = new Set(['SPAN', 'BR', 'I', 'B', 'EM', 'STRONG', 'A', 'SUP', 'SUB']);

// A text leaf: has real text and only inline children (span/br/…), so the
// headline's trailing accent <span> is preserved rather than split off.
function isTextLeaf(el) {
  if (!el.textContent.trim()) return false;
  let hasText = false;
  for (const n of el.childNodes) {
    if (n.nodeType === Node.TEXT_NODE) { if (n.textContent.trim()) hasText = true; }
    else if (n.nodeType === Node.ELEMENT_NODE && !INLINE.has(n.tagName)) return false;
  }
  return hasText;
}

function anatomize(root) {
  const mediaZones = [];
  const zoneDescendants = new Set();
  for (const el of root.querySelectorAll('div[style]')) {
    const style = el.getAttribute('style') || '';
    if (style.includes('repeating-linear-gradient') && MEDIA_LABEL.test(el.textContent)) {
      mediaZones.push(el);
      for (const d of el.querySelectorAll('*')) zoneDescendants.add(d);
    }
  }
  const raw = [];
  for (const el of root.querySelectorAll('*')) {
    if (zoneDescendants.has(el) || mediaZones.includes(el)) continue;
    if (isTextLeaf(el)) raw.push(el);
  }
  // Drop inline leaves nested inside another leaf (e.g. a headline's trailing
  // accent-period <span>, the gold "+" inside a big number) — they're edited
  // as part of their parent, not as separate fields.
  const set = new Set(raw);
  const textLeaves = raw.filter(el => {
    for (let p = el.parentElement; p; p = p.parentElement) if (set.has(p)) return false;
    return true;
  });
  return { root, textLeaves, mediaZones };
}

// Editable value: text nodes + <br>→\n; inline element children (accent spans)
// are ignored here and preserved on write.
function leafText(el) {
  let out = '';
  for (const n of el.childNodes) {
    if (n.nodeType === Node.TEXT_NODE) out += n.textContent;
    else if (n.tagName === 'BR') out += '\n';
  }
  return out.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();
}

function setLeafText(el, value) {
  const kept = [];
  for (const n of [...el.childNodes]) {
    if (n.nodeType === Node.TEXT_NODE || n.tagName === 'BR') el.removeChild(n);
    else kept.push(n);
  }
  const frag = document.createDocumentFragment();
  value.split('\n').forEach((line, i) => {
    if (i) frag.appendChild(document.createElement('br'));
    frag.appendChild(document.createTextNode(line));
  });
  el.insertBefore(frag, el.firstChild || null);  // text before any trailing accent span
}

// Name a text field by its role in the layout, read from the element's own
// inline styling — so labels stay meaningful (and never go stale) as the copy
// is edited. Duplicate roles are numbered by the caller.
function roleFor(el) {
  const S = p => {
    const m = (el.getAttribute('style') || '').match(new RegExp(p + '\\s*:\\s*([^;]+)'));
    return m ? m[1].trim() : '';
  };
  const fam = S('font-family');
  const size = parseFloat(S('font-size')) || 0;
  const italic = S('font-style') === 'italic';
  const upper = /uppercase/.test(S('text-transform'));
  const ls = parseFloat(S('letter-spacing')) || 0;
  const tok = (S('color').match(/var\(--(\w+)\)/) || [])[1] || '';
  const serif = /Bodoni/.test(fam);
  const txt = el.textContent.trim();

  if (tok === 'ghost' || size >= 300) return 'Slide number';
  if (serif && /^[A-Za-z]{1,3}$/.test(txt) && size <= 60) return 'Monogram';
  if (el.closest('[data-block="hiring"]')) return (upper ? 'Field label' : serif ? 'Field value' : 'Field value');
  if (el.closest('[data-block="milestone"]')) return italic ? 'Italic line' : 'Big number';
  if (/Archivo/.test(fam) && upper) return (ls >= 0.25 || size >= 20) ? 'Eyebrow' : 'Byline';
  if (serif && italic) return 'Italic line';
  if (serif && size >= 200) return 'Big number';
  if (serif && size >= 70) {
    if (tok === 'gold') return 'Gold line';
    if (tok === 'emph') return 'Emphasis line';
    return 'Headline';
  }
  if (serif) return 'Name';
  if (/Archivo/.test(fam)) return 'Detail';
  return 'Text';
}

function applyEdits(anatomy, edits) {
  for (const [i, v] of Object.entries(edits.texts)) {
    const el = anatomy.textLeaves[i];
    if (el && v != null) setLeafText(el, v);
  }
  for (const [i, img] of Object.entries(edits.images)) {
    const zone = anatomy.mediaZones[i];
    if (zone && img.src) mountZoneImage(zone, img);
  }
}

// palette + variant are re-applied on every render so preview == export
function applyDynamic(board, item, edits) {
  applyPalette(board, edits.palette || item.palette || 'Blush');
  if (item.variant) applyVariant(board, edits.variant || item.variant[0]);
}

function mountZoneImage(zone, img) {
  zone.style.position = 'relative';
  zone.style.overflow = 'hidden';
  let tag = zone.querySelector('img[data-li-img]');
  if (!tag) {
    tag = document.createElement('img');
    tag.setAttribute('data-li-img', '1');
    tag.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;';
    zone.insertBefore(tag, zone.firstChild);
  }
  tag.src = img.src;
  tag.style.transform = 'translate(' + img.x + '%,' + img.y + '%) scale(' + img.scale + ')';
  for (const el of zone.childNodes) {
    if (el !== tag && el.nodeType === Node.TEXT_NODE && el.textContent.trim()) el.textContent = '';
  }
  // the placeholder text is the zone's own text; blank it while a photo shows
  if (!zone.querySelector('[data-li-ph]')) {
    for (const c of [...zone.childNodes]) {
      if (c !== tag && c.nodeType === Node.TEXT_NODE) c.textContent = '';
    }
  }
}

/* ---------------- picker ---------------- */

function buildPicker() {
  const nav = $('#picker');
  nav.textContent = '';
  const byCat = { carousel: [], post: [] };
  for (const g of state.lib.groups) byCat[g.category].push({ kind: 'group', ref: g });
  for (const s of state.lib.singles) byCat[s.category].push({ kind: 'single', ref: s });

  for (const cat of state.lib.categories) {
    const entries = byCat[cat.key];
    if (!entries || !entries.length) continue;
    const h = document.createElement('div');
    h.className = 'picker-cat';
    h.innerHTML = '<span>' + cat.label + '</span><em>' + cat.desc + '</em>';
    nav.appendChild(h);
    for (const { kind, ref } of entries) {
      const b = document.createElement('button');
      b.className = 'picker-item';
      b.dataset.id = ref.id;
      b.innerHTML = '<code>' + (ref.code || '') + '</code><span>' + ref.name +
        (kind === 'group' ? ' <em>' + ref.pages.length + ' slides</em>' : '') + '</span>';
      b.addEventListener('click', () => select(kind, ref, b));
      nav.appendChild(b);
    }
  }
}

function select(kind, ref, btn) {
  for (const b of document.querySelectorAll('.picker-item.active')) b.classList.remove('active');
  if (btn) btn.classList.add('active');
  if (kind === 'group') {
    state.group = ref; state.pageIndex = 0; state.item = ref.pages[0];
  } else {
    state.group = null; state.item = ref;
  }
  state.activeZone = null;
  renderStage(); renderPageTabs(); renderPanel(); renderExportButtons();
  $('#empty-hint').style.display = 'none';
  $('#workbench').style.display = '';
  $('#current-name').textContent =
    (state.group ? state.group.code + ' · ' + state.group.name + ' · ' + state.item.name : state.item.code + ' · ' + state.item.name) +
    ' — 1080 × 1080';
}

/* ---------------- stage ---------------- */

let stageAnatomy = null;

function renderStage() {
  const stage = $('#stage');
  stage.textContent = '';
  const holder = document.createElement('div');
  holder.innerHTML = state.item.html;
  const board = holder.firstElementChild;
  board.style.transform = 'none';
  stageAnatomy = anatomize(board);
  const edits = defaultsFor(state.item);
  applyEdits(stageAnatomy, edits);
  applyDynamic(board, state.item, edits);
  decorateZones(stageAnatomy);
  stage.appendChild(board);
  fitStage();
}

function fitStage() {
  if (!state.item) return;
  const stage = $('#stage');
  const board = stage.firstElementChild;
  if (!board) return;
  const availW = stage.parentElement.clientWidth - 48;
  const availH = window.innerHeight - 230;
  const scale = Math.min(availW / state.item.w, availH / state.item.h, 0.62);
  board.style.transform = 'scale(' + scale + ')';
  board.style.transformOrigin = 'top left';
  stage.style.width = state.item.w * scale + 'px';
  stage.style.height = state.item.h * scale + 'px';
}
window.addEventListener('resize', fitStage);

function decorateZones(anatomy) {
  anatomy.mediaZones.forEach((zone, i) => {
    zone.classList.add('li-zone');
    zone.addEventListener('click', e => {
      e.stopPropagation();
      state.activeZone = i;
      if (!editsFor(state.item.id).images[i]) pickImage(i);
      renderImageControls();
    });
    zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('li-zone-drag'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('li-zone-drag'));
    zone.addEventListener('drop', e => {
      e.preventDefault(); zone.classList.remove('li-zone-drag');
      const f = e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) loadImageFile(i, f);
    });
  });
}

function pickImage(zoneIndex) {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'image/*';
  input.onchange = () => input.files[0] && loadImageFile(zoneIndex, input.files[0]);
  input.click();
}

function loadImageFile(zoneIndex, file) {
  const reader = new FileReader();
  reader.onload = () => {
    editsFor(state.item.id).images[zoneIndex] = { src: reader.result, scale: 1, x: 0, y: 0 };
    state.activeZone = zoneIndex;
    renderStage(); renderImageControls();
  };
  reader.readAsDataURL(file);
}

/* ---------------- panel ---------------- */

function renderPageTabs() {
  const bar = $('#page-tabs');
  bar.textContent = '';
  if (!state.group) { bar.style.display = 'none'; return; }
  bar.style.display = '';
  state.group.pages.forEach((page, i) => {
    const b = document.createElement('button');
    b.className = 'page-tab' + (i === state.pageIndex ? ' active' : '');
    b.textContent = (i + 1);
    b.title = page.name;
    b.addEventListener('click', () => {
      state.pageIndex = i; state.item = state.group.pages[i]; state.activeZone = null;
      renderStage(); renderPanel(); renderPageTabs();
      $('#current-name').textContent = state.group.code + ' · ' + state.group.name + ' · ' + page.name + ' — 1080 × 1080';
    });
    bar.appendChild(b);
  });
}

function renderPanel() {
  const wrap = $('#fields');
  wrap.textContent = '';
  const edits = defaultsFor(state.item);

  // colour-way
  const style = document.createElement('div');
  style.className = 'control-block';
  style.innerHTML = '<div class="ctl-label">Colour-way</div>';
  const pal = document.createElement('select');
  pal.className = 'ctl-select';
  for (const name of PALETTE_NAMES) {
    const o = document.createElement('option');
    o.value = name; o.textContent = name;
    if (name === edits.palette) o.selected = true;
    pal.appendChild(o);
  }
  pal.addEventListener('change', () => {
    edits.palette = pal.value;
    applyPalette($('#stage').firstElementChild, pal.value);
    persist();
  });
  style.appendChild(pal);

  if (state.item.variant) {
    const vl = document.createElement('div');
    vl.className = 'ctl-label'; vl.style.marginTop = '10px'; vl.textContent = 'Variant';
    const vs = document.createElement('select'); vs.className = 'ctl-select';
    for (const v of state.item.variant) {
      const o = document.createElement('option');
      o.value = v; o.textContent = v;
      if (v === edits.variant) o.selected = true;
      vs.appendChild(o);
    }
    vs.addEventListener('change', () => {
      edits.variant = vs.value;
      applyVariant($('#stage').firstElementChild, vs.value);
      persist();
    });
    style.append(vl, vs);
  }
  wrap.appendChild(style);

  // text fields, labelled by role (numbered when a role repeats on the board)
  const fields = [];
  stageAnatomy.textLeaves.forEach((el, i) => {
    const original = leafText(el);
    if (!original) return;
    const current = edits.texts[i] != null ? edits.texts[i] : original;
    fields.push({ i, current, original, role: roleFor(el),
      isPlaceholder: /^\s*\[[\s\S]*\]\s*$/.test(original) });
  });
  const totals = {};
  fields.forEach(f => { totals[f.role] = (totals[f.role] || 0) + 1; });
  const seen = {};
  fields.forEach(f => {
    seen[f.role] = (seen[f.role] || 0) + 1;
    f.label = totals[f.role] > 1 ? f.role + ' ' + seen[f.role] : f.role;
  });
  const placeholders = fields.filter(f => f.isPlaceholder);
  const samples = fields.filter(f => !f.isPlaceholder);

  const addSection = (title, list, open) => {
    if (!list.length) return;
    const det = document.createElement('details');
    det.open = open;
    det.innerHTML = '<summary>' + title + ' <em>' + list.length + '</em></summary>';
    for (const f of list) {
      const label = document.createElement('label');
      label.className = 'field';
      label.title = f.original.replace(/\s*\n\s*/g, ' ');  // original copy on hover
      label.innerHTML = '<span>' + f.label + '</span>';
      const ta = document.createElement('textarea');
      ta.rows = Math.min(4, Math.max(1, Math.ceil(f.current.length / 36)));
      ta.value = f.current;
      ta.addEventListener('input', () => {
        edits.texts[f.i] = ta.value;
        const el = stageAnatomy.textLeaves[f.i];
        if (el) setLeafText(el, ta.value);
        persist();
      });
      label.appendChild(ta);
      det.appendChild(label);
    }
    wrap.appendChild(det);
  };
  addSection('Placeholders', placeholders, true);
  addSection('Editable text', samples, true);

  if (stageAnatomy.mediaZones.length) {
    const note = document.createElement('p');
    note.className = 'zone-note';
    note.textContent = 'Photo zone — click or drop an image onto the hatched area in the preview.';
    wrap.appendChild(note);
  }
  renderImageControls();
}

function renderImageControls() {
  const box = $('#image-controls');
  const edits = editsFor(state.item.id);
  const i = state.activeZone;
  if (i == null || !edits.images[i]) { box.style.display = 'none'; return; }
  const img = edits.images[i];
  box.style.display = '';
  box.innerHTML = '<div class="ic-title">Photo</div>';
  const sliders = [['Scale', 'scale', 1, 3, 0.01], ['Horizontal', 'x', -60, 60, 1], ['Vertical', 'y', -60, 60, 1]];
  for (const [label, key, min, max, step] of sliders) {
    const row = document.createElement('label');
    row.className = 'ic-row';
    row.innerHTML = '<span>' + label + '</span>';
    const input = document.createElement('input');
    Object.assign(input, { type: 'range', min, max, step, value: img[key] });
    input.addEventListener('input', () => {
      img[key] = parseFloat(input.value);
      const zone = stageAnatomy.mediaZones[i];
      if (zone) mountZoneImage(zone, img);
    });
    row.appendChild(input);
    box.appendChild(row);
  }
  const actions = document.createElement('div');
  actions.className = 'ic-actions';
  const replace = document.createElement('button');
  replace.textContent = 'Replace';
  replace.addEventListener('click', () => pickImage(i));
  const remove = document.createElement('button');
  remove.textContent = 'Remove';
  remove.addEventListener('click', () => {
    delete edits.images[i]; state.activeZone = null; renderStage(); renderImageControls();
  });
  actions.append(replace, remove);
  box.appendChild(actions);
}

/* ---------------- export ---------------- */

function setBusy(msg) {
  const el = $('#busy');
  if (msg) { el.textContent = msg; el.style.display = ''; } else el.style.display = 'none';
}

// html-to-image resolves its raster inside requestAnimationFrame, which
// browsers freeze in hidden/background tabs. Race rAF against a short timer
// during export so a tab switch can't hang it (each callback still fires once).
function patchRafForExport() {
  const native = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = cb => {
    let done = false;
    const run = t => { if (!done) { done = true; cb(t); } };
    const id = native(run);
    setTimeout(() => run(performance.now()), 80);
    return id;
  };
  return () => { window.requestAnimationFrame = native; };
}

async function renderToCanvas(item) {
  const holder = $('#export-holder');
  holder.textContent = '';
  const tmp = document.createElement('div');
  tmp.innerHTML = item.html;
  const board = tmp.firstElementChild;
  board.style.transform = 'none';
  const anatomy = anatomize(board);
  const edits = defaultsFor(item);
  applyEdits(anatomy, edits);
  applyDynamic(board, item, edits);
  holder.appendChild(board);

  await document.fonts.ready;
  const unpatch = patchRafForExport();
  let big;
  try {
    big = await htmlToImage.toCanvas(board, { width: item.w, height: item.h, pixelRatio: 2, cacheBust: false });
  } finally { unpatch(); }
  holder.textContent = '';
  const out = document.createElement('canvas');
  out.width = item.w; out.height = item.h;
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(big, 0, 0, item.w, item.h);
  return out;
}

const canvasBlob = c => new Promise(r => c.toBlob(r, 'image/png'));

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

const fileBase = ref => (ref.code ? ref.code + '_' : '') + ref.name.replace(/[^\w]+/g, '_').replace(/^_+|_+$/g, '');

async function exportCurrentPng() {
  setBusy('Rendering PNG…');
  try {
    const canvas = await renderToCanvas(state.item);
    const base = state.group
      ? fileBase(state.group) + '_' + String(state.pageIndex + 1).padStart(2, '0')
      : fileBase(state.item);
    download(await canvasBlob(canvas), base + '.png');
  } finally { setBusy(null); }
}

async function exportGroupZip() {
  const zip = new JSZip();
  const base = fileBase(state.group);
  try {
    for (let i = 0; i < state.group.pages.length; i++) {
      setBusy('Rendering slide ' + (i + 1) + ' / ' + state.group.pages.length + '…');
      const canvas = await renderToCanvas(state.group.pages[i]);
      zip.file(base + '_' + String(i + 1).padStart(2, '0') + '.png', await canvasBlob(canvas));
    }
    setBusy('Zipping…');
    download(await zip.generateAsync({ type: 'blob' }), base + '.zip');
  } finally { setBusy(null); }
}

async function exportGroupPdf() {
  const { jsPDF } = window.jspdf;
  const g = state.group;
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'px', format: [g.w, g.h], hotfixes: ['px_scaling'] });
  try {
    for (let i = 0; i < g.pages.length; i++) {
      setBusy('Rendering slide ' + (i + 1) + ' / ' + g.pages.length + '…');
      const canvas = await renderToCanvas(g.pages[i]);
      if (i) pdf.addPage([g.w, g.h], 'portrait');
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, g.w, g.h);
    }
    pdf.save(fileBase(g) + '.pdf');
  } finally { setBusy(null); }
}

function renderExportButtons() {
  $('#export-single').style.display = '';
  $('#export-zip').style.display = state.group ? '' : 'none';
  $('#export-pdf').style.display = state.group ? '' : 'none';
  $('#export-single').textContent = state.group ? 'Export this slide · PNG' : 'Export PNG';
}

/* ---------------- boot ---------------- */

async function boot() {
  restore();
  state.lib = await loadLibrary();
  buildPicker();
  $('#export-single').addEventListener('click', exportCurrentPng);
  $('#export-zip').addEventListener('click', exportGroupZip);
  $('#export-pdf').addEventListener('click', exportGroupPdf);
  $('#lib-count').textContent = (state.lib.singles.length) + ' posts · 1 carousel (' + state.lib.groups[0].pages.length + ' slides)';
}

window.liStudio = { state, renderToCanvas, editsFor, defaultsFor };

boot().catch(err => {
  $('#empty-hint').textContent = 'Failed to load template library: ' + err.message;
  console.error(err);
});
