import { GENRES, STARTERS, genreById } from './genres.js';
import {
  FILM_SIMS, GRAIN, EFFECT, WB_MODES, DR, DEFAULT_LOOK, LOOK_CONTROLS,
  deriveRecipe, emptyRecipe, recipeSettings, simById, grainName,
} from './recipe.js';
import { CAMERAS, cameraById, cameraRanges, adaptRecipe } from './cameras.js';
import { renderRecipe, loadImageData, makeThumb, downscale } from './render.js';
import { Archive, Backups, filterRecipes } from './archive.js';
import { FujiCamera, sanitizeName, rawToJSON, rawFromJSON } from './camera.js';
import { BridgeDevice } from './ptp.js';
import { Photos, imageDataToBlob } from './photos.js';
import { t, getLang, setLang, locale, Settings } from './i18n.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sign = v => (v > 0 ? '+' : '') + v;
const main = $('#main');
const simName = id => t(simById(id).name);
const recipeCam = r => cameraById(r.camera || 'xt5');     // ältere Rezepte entstanden für die X-T5
const photoKey = (g, i) => `${g}:${i}`;

const state = {
  view: 'create', step: 1, genre: null, look: { ...DEFAULT_LOOK },
  recipe: null, manual: false, images: [null, null, null], full: [null, null, null], imgStatus: ['', '', ''],
  custom: [false, false, false], adaptNote: null,
  compare: 'after', split: 0.5,
  starter: 'natural',
  cam: cameraById(Settings.get().camera),
  photoBlobs: new Map(), photoURLs: new Map(),
  filters: { q: '', genres: [], sim: '', model: '', color: '', grain: '', tone: '', fav: false, onCamera: false, sort: 'new', tag: '' },
  camera: null, slots: null, busy: false, log: [], pendingTransfer: null,
};
const ranges = () => cameraRanges(state.cam);

// ───────────────────────── Allgemein ─────────────────────────
function toast(msg, kind = '') {
  const el = $('#toast');
  el.textContent = msg; el.className = 'toast show ' + kind;
  clearTimeout(toast.t); toast.t = setTimeout(() => (el.className = 'toast'), 3600);
}
function setView(v) {
  state.view = v;
  $$('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.view === v));
  render();
}
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setView(b.dataset.view); });

function updateCounts() {
  $('#archive-count').textContent = Archive.all().length || '';
  $('#cam-dot').classList.toggle('on', !!state.camera?.connected);
}
function render() {
  updateCounts();
  if (state.view === 'create') renderCreate();
  else if (state.view === 'archive') renderArchive();
  else renderCamera();
  window.scrollTo({ top: 0 });
}

// ── Kopfzeile: Kameramodell + Sprache ──
function cameraOptions(selected) {
  const groups = [];
  for (const c of CAMERAS) {
    let g = groups.find(x => x.label === c.label);
    if (!g) groups.push(g = { label: c.label, items: [] });
    g.items.push(c);
  }
  return groups.map(g => `<optgroup label="${g.label}">${g.items.map(c =>
    `<option value="${c.id}" ${c.id === selected ? 'selected' : ''}>${c.name}</option>`).join('')}</optgroup>`).join('');
}
function renderHeader() {
  document.title = 'Filmsimulation Studio';
  $('#brand-sub').textContent = t('für {model}', { model: state.cam.name });
  $('[data-view="create"] .tab-label').textContent = t('Neue Simulation');
  $('[data-view="archive"] .tab-label').textContent = t('Archiv');
  $('[data-view="camera"] .tab-label').textContent = t('Kamera');
  $('#top-controls').innerHTML = `
    <label class="model-pick" title="${t('Für welches Kameramodell sollen Rezepte erstellt werden?')}">
      <span>${t('Modell')}</span><select id="model">${cameraOptions(state.cam.id)}</select></label>
    <div class="lang" role="group" aria-label="${t('Sprache')}">
      <button data-lang="de" class="${getLang() === 'de' ? 'active' : ''}">DE</button>
      <button data-lang="en" class="${getLang() === 'en' ? 'active' : ''}">EN</button>
    </div>`;
  $('#model').onchange = e => setCameraModel(e.target.value, true);
  $$('[data-lang]').forEach(b => b.onclick = () => { setLang(b.dataset.lang); renderHeader(); rerenderKeepScroll(); });
}
function rerenderKeepScroll() {
  const y = window.scrollY;
  updateCounts();
  if (state.view === 'create') renderCreate(); else if (state.view === 'archive') renderArchive(); else renderCamera();
  window.scrollTo({ top: y });
}

function setCameraModel(id, byUser) {
  if (id === state.cam.id) return;
  state.cam = cameraById(id);
  Settings.set({ camera: id });
  renderHeader();
  if (state.recipe) {
    if (!state.manual && state.genre) updateLook();
    else {
      const { recipe, changes } = adaptRecipe(state.recipe, state.cam);
      state.recipe = { ...recipe, camera: state.cam.id };
      state.adaptNote = changes.length ? changes : null;
    }
  }
  if (byUser) toast(t('Rezepte werden jetzt für die {model} erstellt', { model: state.cam.name }));
  rerenderKeepScroll();
}

function openModal(html, onMount) {
  const m = $('#modal');
  m.innerHTML = `<div class="modal-card">${html}</div>`;
  m.classList.remove('hidden');
  m.onclick = e => { if (e.target === m || e.target.closest('[data-close]')) closeModal(); };
  onMount?.(m);
}
function closeModal() { $('#modal').classList.add('hidden'); $('#modal').innerHTML = ''; }
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function pickFile(onFile) {
  const inp = $('#file-input');
  inp.onchange = () => { if (inp.files[0]) onFile(inp.files[0]); inp.value = ''; };
  inp.click();
}

// Ersatzbild, falls die Beispielfotos offline nicht geladen werden können
function fallbackImage(i) {
  const c = document.createElement('canvas'); c.width = 720; c.height = 480;
  const x = c.getContext('2d');
  const sky = x.createLinearGradient(0, 0, 0, 300);
  sky.addColorStop(0, ['#4a7fc1', '#e9a46b', '#3a4f7a'][i]); sky.addColorStop(1, '#f2e6d0');
  x.fillStyle = sky; x.fillRect(0, 0, 720, 480);
  x.fillStyle = '#3d6b35'; x.fillRect(0, 300, 720, 180);
  const patches = ['#c0392b', '#e67e22', '#f1c40f', '#27ae60', '#2980b9', '#8e44ad', '#d9a58a', '#222'];
  patches.forEach((p, k) => { x.fillStyle = p; x.fillRect(40 + k * 82, 360, 70, 70); });
  x.fillStyle = '#d6a58b'; x.beginPath(); x.arc(560, 200, 70, 0, 7); x.fill();
  return x.getImageData(0, 0, 720, 480);
}

// Vollbild für die Großansicht, verkleinerte Kopie für die schnelle Live-Vorschau
function setImage(i, full) {
  state.full[i] = full;
  state.images[i] = downscale(full, i === 0 ? 1000 : 640);
}

// ── Eigene Genre-Fotos ──
async function loadPhotoCache() {
  try {
    const all = await Photos.all();
    for (const [k, blob] of all) { state.photoBlobs.set(k, blob); state.photoURLs.set(k, URL.createObjectURL(blob)); }
  } catch (e) { console.warn('Fotos konnten nicht geladen werden', e); }
  if (state.view === 'create' && state.step === 1) renderGenreStep();
}
const genreThumb = (g, i) => state.photoURLs.get(photoKey(g.id, i)) || g.images[i].replace('w=1800', 'w=500');
const genreHasCustom = g => [0, 1, 2].some(i => state.photoBlobs.has(photoKey(g.id, i)));

async function loadOne(genre, i) {
  const blob = state.photoBlobs.get(photoKey(genre.id, i));
  state.custom[i] = !!blob;
  try { setImage(i, await loadImageData(blob || genre.images[i])); state.imgStatus[i] = ''; }
  catch { setImage(i, fallbackImage(i)); state.imgStatus[i] = 'fallback'; }
}
async function loadGenreImages(genre) {
  state.images = [null, null, null]; state.full = [null, null, null];
  state.imgStatus = ['loading', 'loading', 'loading'];
  await Promise.all([0, 1, 2].map(async i => {
    await loadOne(genre, i);
    if (state.genre?.id === genre.id) paintCanvases();
  }));
}

/** Speichert ein eigenes Foto dauerhaft als Beispielfoto i des Genres. */
async function saveGenrePhoto(gid, i, file) {
  const full = await loadImageData(file, 2000);
  const blob = await imageDataToBlob(full);
  await Photos.set(gid, i, blob);
  const k = photoKey(gid, i);
  if (state.photoURLs.has(k)) URL.revokeObjectURL(state.photoURLs.get(k));
  state.photoBlobs.set(k, blob); state.photoURLs.set(k, URL.createObjectURL(blob));
  if (state.genre?.id === gid) {
    setImage(i, downscale(full, 1800)); state.custom[i] = true; state.imgStatus[i] = ''; paintCanvases();
  }
}
async function resetGenrePhoto(gid, i) {
  await Photos.remove(gid, i);
  const k = photoKey(gid, i);
  if (state.photoURLs.has(k)) URL.revokeObjectURL(state.photoURLs.get(k));
  state.photoBlobs.delete(k); state.photoURLs.delete(k);
  if (state.genre?.id === gid) { state.imgStatus[i] = 'loading'; paintCanvases(); await loadOne(state.genre, i); paintCanvases(); }
}

function openPhotoManager(gid) {
  const g = genreById(gid);
  const draw = m => {
    $('.pm-grid', m).innerHTML = [0, 1, 2].map(i => {
      const own = state.photoBlobs.has(photoKey(gid, i));
      return `<div class="pm-tile ${own ? 'own' : ''}" data-i="${i}">
        <div class="pm-img" style="background-image:url('${genreThumb(g, i)}')"></div>
        <div class="pm-body"><strong>${t('Foto {n}', { n: i + 1 })}</strong><small>${own ? t('Eigenes Foto') : t('Standardfoto')}</small></div>
        <div class="pm-actions">
          <button class="ghost small" data-pick="${i}">${t('Foto wählen')}</button>
          ${own ? `<button class="link" data-reset="${i}">${t('Standard wiederherstellen')}</button>` : ''}
        </div></div>`;
    }).join('');
  };
  openModal(`<button class="close" data-close>×</button>
    <div class="photo-manager">
      <h2>${g.icon} ${t(g.name)}: ${t('Beispielfotos')}</h2>
      <p class="hint">${t('Eigene Fotos ersetzen die Standardfotos dauerhaft für dieses Genre. Sie bleiben nur auf diesem Mac gespeichert. Foto wählen oder per Drag & Drop auf eine Kachel ziehen.')}</p>
      <div class="pm-grid"></div>
      <div class="actions"><button class="primary" data-close>${t('Fertig')}</button></div>
    </div>`, m => {
    m.querySelector('.modal-card').classList.add('mid');
    draw(m);
    const save = async (i, file) => {
      try { await saveGenrePhoto(gid, i, file); draw(m); toast(t('Foto {n} für „{genre}“ gespeichert', { n: i + 1, genre: t(g.name) })); }
      catch (e) { toast(e.message, 'error'); }
    };
    m.addEventListener('click', async e => {
      const p = e.target.closest('[data-pick]'), r = e.target.closest('[data-reset]');
      if (p) pickFile(f => save(Number(p.dataset.pick), f));
      if (r) { await resetGenrePhoto(gid, Number(r.dataset.reset)); draw(m); toast(t('Standardfoto wiederhergestellt')); }
    });
    m.addEventListener('dragover', e => { const tile = e.target.closest('.pm-tile'); if (tile) { e.preventDefault(); tile.classList.add('drop'); } });
    m.addEventListener('dragleave', e => e.target.closest('.pm-tile')?.classList.remove('drop'));
    m.addEventListener('drop', e => {
      const tile = e.target.closest('.pm-tile'); if (!tile) return;
      e.preventDefault(); tile.classList.remove('drop');
      const f = e.dataTransfer.files[0]; if (f) save(Number(tile.dataset.i), f);
    });
  });
  // Beim Schließen die Genre-Übersicht aktualisieren (neue Vorschaubilder)
  const obs = new MutationObserver(() => {
    if ($('#modal').classList.contains('hidden')) { obs.disconnect(); if (state.view === 'create' && state.step === 1) renderGenreStep(); }
  });
  obs.observe($('#modal'), { attributes: true });
}

// ───────────────────────── Erstellen: Schritt 1–3 ─────────────────────────
function stepper() {
  const steps = [t('Genre'), t('Look gestalten'), t('Rezept & Speichern')];
  return `<ol class="stepper">${steps.map((s, i) => `
    <li class="${state.step === i + 1 ? 'current' : state.step > i + 1 ? 'done' : ''}" data-step="${i + 1}">
      <span>${i + 1}</span>${s}</li>`).join('')}</ol>`;
}

function renderCreate() {
  if (state.step === 1) return renderGenreStep();
  if (state.step === 2) return renderLookStep();
  return renderRecipeStep();
}

function bindStepper() {
  $$('.stepper li').forEach(li => li.addEventListener('click', () => {
    const s = Number(li.dataset.step);
    if (s < state.step || (s === 2 && state.genre) || (s === 3 && state.recipe)) { state.step = s; render(); }
  }));
}

function renderGenreStep() {
  main.innerHTML = `
    ${stepper()}
    <section class="intro">
      <h1>${t('Was fotografierst du?')}</h1>
      <p>${t('Wähle die Art der Fotografie. Danach passt du den Look an drei Beispielfotos an – daraus wird die Filmsimulation für deine {model} abgeleitet.', { model: state.cam.name })}</p>
    </section>
    <div class="genre-grid">
      ${GENRES.map(g => `
        <div class="genre-card ${state.genre?.id === g.id ? 'selected' : ''}" data-genre="${g.id}" role="button" tabindex="0">
          <div class="genre-img" style="background-image:url('${genreThumb(g, 0)}')">
            ${genreHasCustom(g) ? `<span class="own-badge">${t('Eigene Fotos')}</span>` : ''}
          </div>
          <div class="genre-body"><span class="genre-icon">${g.icon}</span><strong>${t(g.name)}</strong><small>${t(g.desc)}</small></div>
          <button class="genre-photos" data-photos="${g.id}" title="${t('Eigene Beispielfotos für dieses Genre festlegen')}">${t('Fotos ändern')}</button>
        </div>`).join('')}
    </div>`;
  bindStepper();
  const grid = $('.genre-grid');
  const choose = id => {
    const g = genreById(id);
    state.genre = g; state.look = { ...DEFAULT_LOOK }; state.starter = 'natural';
    state.manual = false; state.recipe = null; state.editingId = null; state.adaptNote = null;
    state.step = 2; render();
    loadGenreImages(g);
  };
  grid.addEventListener('click', e => {
    const p = e.target.closest('[data-photos]');
    if (p) { e.stopPropagation(); return openPhotoManager(p.dataset.photos); }
    const c = e.target.closest('[data-genre]'); if (c) choose(c.dataset.genre);
  });
  grid.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-genre]')) { e.preventDefault(); choose(e.target.dataset.genre); }
  });
}

function sliderHTML(c) {
  const min = c.min ?? -100, v = state.look[c.key] ?? 0;
  return `<div class="slider" data-key="${c.key}">
    <div class="slider-head"><label>${t(c.label)}</label><output>${v > 0 && min < 0 ? '+' : ''}${v}</output></div>
    <input type="range" min="${min}" max="100" step="1" value="${v}" data-look="${c.key}">
    <div class="slider-ends"><span>${t(c.left)}</span><span>${t(c.right)}</span></div>
  </div>`;
}

function lookControlVisible(c, L) {
  if (L.mono && ['saturation', 'warmth'].includes(c.key)) return false;
  if (c.key === 'chrome' && !state.cam.cce) return false;
  if (c.key === 'grain' && !state.cam.grain) return false;
  return true;
}

function renderLookStep() {
  const L = state.look;
  const groups = ['Farbe', 'Licht', 'Textur'];
  main.innerHTML = `
    ${stepper()}
    <div class="look-layout">
      <section class="photos">
        <div class="photos-head">
          <h2>${state.genre.icon} ${t(state.genre.name)}: ${t('Look gestalten')}</h2>
          ${compareBar()}
        </div>
        <div class="derived" id="derived"></div>
        <div class="photo-grid">
          ${[0, 1, 2].map(i => photoFig(i, { hero: i === 0, own: true })).join('')}
        </div>
        <p class="hint">${t('Gedrückt halten zeigt das Original · im Modus „Vorher | Nachher“ den Teiler ziehen · ⤢ öffnet die Großansicht · „Eigenes Foto“ oder Drag & Drop ersetzt das Beispielfoto dauerhaft für dieses Genre, ↺ stellt das Standardfoto wieder her')}</p>
      </section>
      <aside class="controls">
        <h3>${t('Startpunkt')}</h3>
        <div class="chips" id="starters">
          ${STARTERS.map(s => `<button class="chip ${state.starter === s.id ? 'active' : ''}" data-starter="${s.id}">${t(s.name)}</button>`).join('')}
        </div>
        <div class="mono-toggle">
          <label class="switch"><input type="checkbox" id="mono" ${L.mono ? 'checked' : ''}><span></span></label>
          <span>${t('Schwarzweiß')}</span>
          <select id="monoFilter" ${L.mono ? '' : 'hidden'}>
            ${[['none', 'kein Filter'], ['ye', 'Gelbfilter (Standard)'], ['r', 'Rotfilter (dramatisch)'], ['g', 'Grünfilter (Haut/Grün)'], ['sepia', 'Sepia']]
              .map(([v, n]) => `<option value="${v}" ${L.monoFilter === v ? 'selected' : ''}>${t(n)}</option>`).join('')}
          </select>
        </div>
        ${groups.map(g => `<h3>${t(g)}</h3>` + LOOK_CONTROLS.filter(c => c.group === g)
          .filter(c => lookControlVisible(c, L))
          .map(sliderHTML).join('')).join('')}
        ${L.mono && state.cam.monoWC ? sliderHTML({ key: 'monoTone', label: 'S/W-Tönung', left: 'kühl', right: 'warm' }) : ''}
        <div class="actions">
          <button class="ghost" id="back1">${t('Zurück')}</button>
          <button class="primary" id="next2">${t('Weiter: Rezept prüfen →')}</button>
        </div>
      </aside>
    </div>`;
  bindStepper();

  $('#starters').addEventListener('click', e => {
    const b = e.target.closest('[data-starter]'); if (!b) return;
    const s = STARTERS.find(x => x.id === b.dataset.starter);
    state.starter = s.id; state.look = { ...DEFAULT_LOOK, ...s.look }; state.manual = false;
    renderLookStep();
  });
  $('#mono').addEventListener('change', e => { state.look.mono = e.target.checked; state.manual = false; renderLookStep(); });
  $('#monoFilter').addEventListener('change', e => { state.look.monoFilter = e.target.value; state.manual = false; updateLook(); });
  $('#back1').onclick = () => { state.step = 1; render(); };
  $('#next2').onclick = () => { state.step = 3; render(); };
  bindPhotos();
  updateLook();
}

main.addEventListener('input', e => { if (state.view === 'create' && state.step === 2) onLookInput(e); });

function onLookInput(e) {
  const k = e.target.dataset?.look; if (!k) return;
  state.look[k] = Number(e.target.value);
  const out = e.target.closest('.slider').querySelector('output');
  out.textContent = (state.look[k] > 0 && e.target.min < 0 ? '+' : '') + state.look[k];
  state.starter = null; state.manual = false;
  $$('#starters .chip').forEach(c => c.classList.remove('active'));
  updateLook();
}

/** Look → Rezept, passend zum gewählten Kameramodell */
function derive(look) {
  return adaptRecipe(deriveRecipe(look, state.genre, state.cam), state.cam).recipe;
}

function updateLook() {
  if (!state.manual) {
    const base = state.recipe || emptyRecipe();
    state.recipe = { ...base, ...derive(state.look), look: { ...state.look }, genre: state.genre.id, camera: state.cam.id };
    state.adaptNote = null;
  }
  const d = $('#derived');
  if (d) d.innerHTML = derivedHTML(state.recipe);
  paintCanvases();
}

function derivedHTML(r) {
  const rows = recipeSettings(r, state.cam);
  return `<div class="derived-head"><span class="label">${t('Abgeleitete Filmsimulation · {model}', { model: state.cam.name })}</span>
    <strong>${simName(r.filmSim)}</strong></div>
    <dl class="settings-mini">${rows.slice(1).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
}

function statusHTML(i) {
  const s = state.imgStatus[i];
  if (s === 'loading') return '<span class="spinner"></span>';
  if (s === 'fallback') return esc(t('Ersatzbild (offline)'));
  return state.custom[i] ? `<span class="own-tag">${t('Eigenes Foto')}</span>` : '';
}

function photoFig(i, { hero = false, own = false, full = false } = {}) {
  return `<figure class="photo ${hero ? 'hero' : ''} ${full ? 'full' : ''} ${state.custom[i] ? 'custom' : ''}" data-idx="${i}" ${full ? 'data-full="1"' : ''}>
    <canvas></canvas>
    <div class="split-line"><span>${t('Original')}</span><span>${t('Rezept')}</span></div>
    <div class="photo-status">${statusHTML(i)}</div>
    <div class="photo-tools">
      ${own ? `<button class="ghost small reset-photo" data-idx="${i}" title="${t('Standardfoto wiederherstellen')}">↺</button>
               <button class="ghost small own-photo" data-idx="${i}">${t('Eigenes Foto')}</button>` : ''}
      ${full ? '' : `<button class="ghost small enlarge" data-idx="${i}" title="${t('Großansicht')}">⤢</button>`}
    </div>
    <span class="compare-badge">${t('Original')}</span>
  </figure>`;
}

function compareBar() {
  return `<div class="compare-bar">${[['after', 'Rezept'], ['split', 'Vorher | Nachher'], ['before', 'Original']]
    .map(([v, n]) => `<button class="${state.compare === v ? 'active' : ''}" data-compare="${v}">${t(n)}</button>`).join('')}</div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-compare]'); if (!b) return;
  state.compare = b.dataset.compare;
  $$('[data-compare]').forEach(x => x.classList.toggle('active', x.dataset.compare === state.compare));
  paintCanvases();
});

const renderKey = r => JSON.stringify([r.filmSim, r.grain, r.ccEffect, r.ccFxBlue, r.wbMode, r.wbKelvin, r.wbShiftR, r.wbShiftB,
  r.dr, r.highlight, r.shadow, r.color, r.sharpness, r.clarity, r.monoWC, r.monoMG]);

let paintQueued = false;
function paintCanvases() {
  if (paintQueued) return;
  paintQueued = true;
  requestAnimationFrame(() => {
    paintQueued = false;
    if (!state.recipe) return;
    const key = renderKey(state.recipe);
    $$('.photo').forEach(fig => {
      const i = Number(fig.dataset.idx);
      const src = fig.dataset.full ? state.full[i] : state.images[i];
      const cv = $('canvas', fig);
      $('.photo-status', fig).innerHTML = statusHTML(i);
      fig.classList.toggle('custom', state.custom[i]);
      if (!src) return;
      if (cv.width !== src.width || cv.height !== src.height) { cv.width = src.width; cv.height = src.height; }
      // Ergebnis zwischenspeichern: Teiler ziehen / Vergleichen rendert nicht neu
      if (fig._src !== src || fig._key !== key) { fig._out = renderRecipe(src, state.recipe); fig._src = src; fig._key = key; }
      const mode = fig.classList.contains('comparing') ? 'before' : state.compare;
      const ctx = cv.getContext('2d');
      if (mode === 'before') ctx.putImageData(src, 0, 0);
      else {
        ctx.putImageData(fig._out, 0, 0);
        if (mode === 'split') ctx.putImageData(src, 0, 0, 0, 0, Math.round(src.width * state.split), src.height);
      }
      fig.classList.toggle('split', mode === 'split');
      fig.style.setProperty('--split', (state.split * 100).toFixed(2) + '%');
    });
  });
}

function bindPhotos(scope = document) {
  $$('.photo', scope).forEach(fig => {
    const cv = $('canvas', fig);
    let dragging = false;
    const setSplit = e => {
      const rect = cv.getBoundingClientRect();
      state.split = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      paintCanvases();
    };
    cv.addEventListener('pointerdown', e => {
      if (state.compare === 'split') { dragging = true; cv.setPointerCapture(e.pointerId); setSplit(e); }
      else if (state.compare === 'after') { fig.classList.add('comparing'); paintCanvases(); }
    });
    cv.addEventListener('pointermove', e => { if (dragging) setSplit(e); });
    const off = () => {
      dragging = false;
      if (fig.classList.contains('comparing')) { fig.classList.remove('comparing'); paintCanvases(); }
    };
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => cv.addEventListener(ev, off));
    fig.addEventListener('dragover', e => { e.preventDefault(); fig.classList.add('drop'); });
    fig.addEventListener('dragleave', () => fig.classList.remove('drop'));
    fig.addEventListener('drop', e => {
      e.preventDefault(); fig.classList.remove('drop');
      const f = e.dataTransfer.files[0]; if (f) useOwnPhoto(Number(fig.dataset.idx), f);
    });
  });
  $$('.own-photo', scope).forEach(b => b.addEventListener('click', () => pickFile(f => useOwnPhoto(Number(b.dataset.idx), f))));
  $$('.reset-photo', scope).forEach(b => b.addEventListener('click', async () => {
    await resetGenrePhoto(state.genre.id, Number(b.dataset.idx));
    toast(t('Standardfoto wiederhergestellt'));
  }));
  $$('.enlarge', scope).forEach(b => b.addEventListener('click', () => openLightbox(Number(b.dataset.idx))));
}

function openLightbox(i) {
  openModal(`<button class="close" data-close>×</button>
    <div class="lightbox">
      <div class="lightbox-head"><strong>${simName(state.recipe.filmSim)}</strong>${compareBar()}</div>
      ${photoFig(i, { full: true })}
    </div>`, m => {
    m.querySelector('.modal-card').classList.add('wide');
    bindPhotos(m);
    paintCanvases();
  });
}

async function useOwnPhoto(i, file) {
  try {
    await saveGenrePhoto(state.genre.id, i, file);
    toast(t('Als Foto {n} für „{genre}“ gespeichert', { n: i + 1, genre: t(state.genre.name) }));
  } catch (e) { toast(e.message, 'error'); }
}

// ── Schritt 3: Rezept prüfen, fein justieren, speichern ──
const FIELD_LABEL = { highlight: 'Lichter', shadow: 'Schatten', color: 'Farbe', sharpness: 'Schärfe', nr: 'High-ISO-NR' };
function describeChanges(changes) {
  return changes.map(c => {
    switch (c.key) {
      case 'sim': return t('Filmsimulation {from} → {to}', { from: simName(c.from), to: simName(c.to) });
      case 'grain': return t('Korn-Effekt nicht verfügbar → aus');
      case 'grainSize': return t('Korngröße nicht wählbar → klein');
      case 'cce': return t('Color Chrome Effekt nicht verfügbar → aus');
      case 'ccfxb': return t('Color Chrome FX Blau nicht verfügbar → aus');
      case 'clarity': return t('Klarheit nicht verfügbar → 0');
      case 'monoWC': case 'monoMG': return t('Monochrom-Tönung nicht verfügbar → 0');
      case 'range': return t('{field} {from} → {to} (Wertebereich)', { field: t(FIELD_LABEL[c.field]), from: sign(c.from), to: sign(c.to) });
      default: return c.key;
    }
  }).filter((v, i, a) => a.indexOf(v) === i);
}

function selectField(key, label, options, value) {
  return `<label class="field"><span>${t(label)}</span><select data-field="${key}">
    ${options.map(o => `<option value="${o.id}" ${String(o.id) === String(value) ? 'selected' : ''}>${esc(o.label ?? t(o.name))}</option>`).join('')}
  </select></label>`;
}
function numField(key, label) {
  const r = ranges()[key], v = state.recipe[key];
  return `<label class="field"><span>${t(label)}</span>
    <div class="stepper-input"><button data-dec="${key}">−</button>
    <input type="number" data-field="${key}" min="${r.min}" max="${r.max}" step="${r.step}" value="${v}">
    <button data-inc="${key}">+</button></div></label>`;
}

function renderRecipeStep() {
  const r = state.recipe;
  const cam = state.cam;
  if (!r.name) r.name = suggestName(r);
  const sim = simById(r.filmSim);
  const sims = FILM_SIMS.filter(s => cam.sims.includes(s.id));
  const grains = cam.grainSize ? GRAIN : GRAIN.filter(g => !/large/.test(g.id)).map(g => ({ ...g, label: grainName(g.id, cam) }));
  const drs = DR.filter(d => cam.drAuto || d.id !== 0xFFFF);
  main.innerHTML = `
    ${stepper()}
    <div class="recipe-layout">
      <section>
        <h2>${t('Dein Rezept')} <span class="model-chip">${cam.name}</span></h2>
        <p class="hint">${t('Die Werte wurden aus deinem Look abgeleitet und an die Möglichkeiten der {model} angepasst. Du kannst jeden Wert hier noch direkt ändern – die Vorschau aktualisiert sich.', { model: cam.name })}</p>
        ${state.adaptNote ? `<div class="alert warn"><b>${t('An die {model} angepasst:', { model: cam.name })}</b> ${esc(describeChanges(state.adaptNote).join(' · '))}</div>` : ''}
        <div class="photos-head">${compareBar()}</div>
        <div class="photo-grid small">
          ${[0, 1, 2].map(i => photoFig(i)).join('')}
        </div>
        <div class="form-grid">
          ${selectField('filmSim', 'Filmsimulation', sims, r.filmSim)}
          ${cam.grain ? selectField('grain', 'Korn-Effekt', grains, r.grain) : ''}
          ${cam.cce ? selectField('ccEffect', 'Color Chrome Effekt', EFFECT, r.ccEffect) : ''}
          ${cam.ccfxb ? selectField('ccFxBlue', 'Color Chrome FX Blau', EFFECT, r.ccFxBlue) : ''}
          ${selectField('wbMode', 'Weißabgleich', WB_MODES, r.wbMode)}
          ${r.wbMode === 'kelvin' ? numField('wbKelvin', 'Kelvin') : ''}
          ${numField('wbShiftR', 'WB-Shift Rot')}
          ${numField('wbShiftB', 'WB-Shift Blau')}
          ${selectField('dr', 'Dynamikbereich', drs, r.dr)}
          ${numField('highlight', 'Lichter')}
          ${numField('shadow', 'Schatten')}
          ${sim.mono
            ? (cam.monoWC ? numField('monoWC', 'Monochrom WC (warm/kühl)') : '') + (cam.monoMG ? numField('monoMG', 'Monochrom MG (magenta/grün)') : '')
            : numField('color', 'Farbe')}
          ${numField('sharpness', 'Schärfe')}
          ${numField('nr', 'High-ISO-NR')}
          ${cam.clarity ? numField('clarity', 'Klarheit') : ''}
        </div>
        ${state.manual ? `<p class="note">${t('✎ Manuell angepasst. Änderungen an den Look-Reglern überschreiben diese Werte.')}</p>` : ''}
      </section>
      <aside class="save-panel">
        <h3>${t('Speichern')}</h3>
        <label class="field"><span>${t('Name (auf der Kamera max. 25 Zeichen)')}</span>
          <input type="text" id="r-name" maxlength="40" value="${esc(r.name)}"></label>
        <div class="cam-name">${t('Kamera-Anzeige:')} <code id="cam-name">${esc(sanitizeName(r.name))}</code></div>
        <label class="field"><span>${t('Tags (mit Komma getrennt)')}</span>
          <input type="text" id="r-tags" placeholder="${t('z.B. sommer, golden hour, reise')}" value="${esc((r.tags || []).join(', '))}"></label>
        <label class="field"><span>${t('Notizen')}</span>
          <textarea id="r-notes" rows="3" placeholder="${t('Wann / wofür eignet sich das Rezept?')}">${esc(r.notes)}</textarea></label>
        <label class="check"><input type="checkbox" id="r-fav" ${r.favorite ? 'checked' : ''}> ${t('Als Favorit markieren')}</label>
        <div class="actions column">
          <button class="primary" id="save">${state.editingId ? t('Änderungen speichern') : t('Im Archiv speichern')}</button>
          ${cam.transfer !== 'none' ? `<button class="accent" id="save-cam">${t('Speichern & auf Kamera übertragen')}</button>` : ''}
          <button class="ghost" id="back2">${t('← Zurück zum Look')}</button>
        </div>
        ${cam.transfer === 'none' ? `<p class="hint">${t('Die {model} erlaubt keine Übertragung per USB. Nutze die Einstellkarte und trage die Werte an der Kamera ein.', { model: cam.name })}</p>` : ''}
        <details class="manual-card" ${cam.transfer === 'none' ? 'open' : ''}><summary>${t('Einstellkarte für manuelle Eingabe')}</summary>
          <dl class="settings-mini">${recipeSettings(r, cam).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
        </details>
      </aside>
    </div>`;
  bindStepper();
  bindPhotos();
  paintCanvases();

  $('.form-grid').addEventListener('change', e => {
    const k = e.target.dataset.field; if (!k) return;
    let v = e.target.value;
    if (e.target.type === 'number' || k === 'dr') v = Number(v);
    setField(k, v);
  });
  $('.form-grid').addEventListener('click', e => {
    const k = e.target.dataset.inc || e.target.dataset.dec; if (!k) return;
    const r0 = ranges()[k];
    setField(k, state.recipe[k] + (e.target.dataset.inc ? r0.step : -r0.step));
  });
  $('#r-name').addEventListener('input', e => { state.recipe.name = e.target.value; $('#cam-name').textContent = sanitizeName(e.target.value); });
  $('#back2').onclick = () => { captureMeta(); state.step = 2; render(); };
  $('#save').onclick = () => { if (saveCurrent()) { toast(t('Im Archiv gespeichert ✓')); resetCreate(); setView('archive'); } };
  $('#save-cam')?.addEventListener('click', () => {
    const saved = saveCurrent();
    if (saved) { state.pendingTransfer = saved.id; resetCreate(); setView('camera'); }
  });
}

function captureMeta() {
  const r = state.recipe;
  if (!$('#r-name')) return;
  r.name = $('#r-name').value;
  r.tags = $('#r-tags').value.split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  r.notes = $('#r-notes').value.trim();
  r.favorite = $('#r-fav').checked;
}

function setField(k, v) {
  captureMeta();
  const r = state.recipe;
  const rg = ranges()[k];
  if (rg) v = Math.max(rg.min, Math.min(rg.max, Math.round(v / rg.step) * rg.step));
  r[k] = v;
  if (k === 'filmSim') {
    const m = simById(v).mono;
    r.look = { ...r.look, mono: m };
    if (m) { r.color = 0; r.ccFxBlue = 'off'; }
  }
  state.manual = true;
  const scroll = window.scrollY;
  renderRecipeStep();
  window.scrollTo({ top: scroll });
}

function suggestName(r) {
  const sim = simName(r.filmSim).split(' /')[0];
  const starter = STARTERS.find(s => s.id === state.starter);
  return `${state.genre ? t(state.genre.name) : ''} ${starter && starter.id !== 'natural' ? t(starter.name) : sim}`.trim();
}

function saveCurrent() {
  captureMeta();
  const r = state.recipe;
  r.name = r.name.trim() || suggestName(r);
  r.genre = r.genre || state.genre?.id;
  r.camera = state.cam.id;
  if (state.images[0]) r.thumb = makeThumb(state.images[0], r);
  try { return Archive.save(structuredClone(r)); }
  catch (e) { toast(e.message, 'error'); return null; }
}
function resetCreate() {
  state.step = 1; state.recipe = null; state.manual = false; state.editingId = null; state.adaptNote = null;
  state.look = { ...DEFAULT_LOOK };
}

function editRecipe(rec) {
  const g = genreById(rec.genre) || GENRES[0];
  const { recipe, changes } = adaptRecipe(structuredClone(rec), state.cam);
  state.genre = g; state.recipe = { ...recipe, camera: state.cam.id }; state.look = { ...DEFAULT_LOOK, ...rec.look };
  state.adaptNote = changes.length ? changes : null;
  state.manual = true; state.editingId = rec.id; state.starter = null; state.step = 3;
  closeModal(); setView('create');
  loadGenreImages(g);
}

// ───────────────────────── Archiv ─────────────────────────
function renderArchive() {
  const all = Archive.all();
  const f = state.filters;
  const tags = [...new Set(all.flatMap(r => r.tags || []))].sort();
  const usedSims = FILM_SIMS.filter(s => all.some(r => r.filmSim === s.id));
  const usedCams = CAMERAS.filter(c => all.some(r => (r.camera || 'xt5') === c.id));
  const opt = (v, cur, label) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${label}</option>`;
  main.innerHTML = `
    <div class="archive-head">
      <h1>${t('Archiv')}</h1>
      <div class="actions">
        <button class="ghost" id="imp">${t('Importieren')}</button>
        <button class="ghost" id="exp" ${all.length ? '' : 'disabled'}>${t('Alle exportieren')}</button>
        <button class="primary" id="new">${t('+ Neue Simulation')}</button>
      </div>
    </div>
    <div class="filters">
      <input type="search" id="f-q" placeholder="${t('Suchen nach Name, Tag, Notiz …')}" value="${esc(f.q)}">
      <div class="chips" id="f-genres">
        ${GENRES.map(g => `<button class="chip ${f.genres.includes(g.id) ? 'active' : ''}" data-g="${g.id}">${g.icon} ${t(g.name)}</button>`).join('')}
      </div>
      <div class="filter-row">
        <select id="f-sim"><option value="">${t('Alle Filmsimulationen')}</option>
          ${usedSims.map(s => opt(s.id, f.sim, t(s.name))).join('')}</select>
        <select id="f-model"><option value="">${t('Alle Kameramodelle')}</option>
          ${usedCams.map(c => opt(c.id, f.model, c.name)).join('')}</select>
        <select id="f-color"><option value="">${t('Farbe & S/W')}</option>
          ${opt('color', f.color, t('Nur Farbe'))}${opt('mono', f.color, t('Nur Schwarzweiß'))}</select>
        <select id="f-tone"><option value="">${t('Jede Farbstimmung')}</option>
          ${opt('warm', f.tone, t('Warm'))}${opt('cool', f.tone, t('Kühl'))}</select>
        <select id="f-grain"><option value="">${t('Korn egal')}</option>
          ${opt('with', f.grain, t('Mit Korn'))}${opt('without', f.grain, t('Ohne Korn'))}</select>
        <select id="f-tag"><option value="">${t('Alle Tags')}</option>
          ${tags.map(x => `<option ${f.tag === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
        <label class="check"><input type="checkbox" id="f-fav" ${f.fav ? 'checked' : ''}> ★ ${t('Favoriten')}</label>
        <label class="check"><input type="checkbox" id="f-cam" ${f.onCamera ? 'checked' : ''}> ${t('Auf Kamera')}</label>
        <select id="f-sort">
          ${opt('new', f.sort, t('Neueste zuerst'))}${opt('old', f.sort, t('Älteste zuerst'))}${opt('name', f.sort, t('Name A–Z'))}</select>
        <button class="link" id="f-reset">${t('Filter zurücksetzen')}</button>
      </div>
    </div>
    <div id="results"></div>`;

  const refresh = () => {
    const list = filterRecipes(Archive.all(), f);
    $('#results').innerHTML = !all.length
      ? `<div class="empty"><p>${t('Noch keine Simulationen gespeichert.')}</p><button class="primary" id="empty-new">${t('Erste Simulation erstellen')}</button></div>`
      : !list.length ? `<div class="empty"><p>${t('Keine Treffer für diese Filter.')}</p></div>`
      : `<p class="result-count">${t('{n} von {total} Simulationen', { n: list.length, total: all.length })}</p>
         <div class="card-grid">${list.map(cardHTML).join('')}</div>`;
    $('#empty-new')?.addEventListener('click', () => setView('create'));
  };
  refresh();

  $('#f-q').addEventListener('input', e => { f.q = e.target.value; refresh(); });
  $('#f-genres').addEventListener('click', e => {
    const b = e.target.closest('[data-g]'); if (!b) return;
    const g = b.dataset.g;
    f.genres = f.genres.includes(g) ? f.genres.filter(x => x !== g) : [...f.genres, g];
    b.classList.toggle('active'); refresh();
  });
  const bindSel = (id, key, prop = 'value') => $(id).addEventListener('change', e => { f[key] = e.target[prop]; refresh(); });
  bindSel('#f-sim', 'sim'); bindSel('#f-model', 'model'); bindSel('#f-color', 'color'); bindSel('#f-tone', 'tone'); bindSel('#f-grain', 'grain');
  bindSel('#f-tag', 'tag'); bindSel('#f-sort', 'sort'); bindSel('#f-fav', 'fav', 'checked'); bindSel('#f-cam', 'onCamera', 'checked');
  $('#f-reset').onclick = () => { Object.assign(f, { q: '', genres: [], sim: '', model: '', color: '', grain: '', tone: '', fav: false, onCamera: false, tag: '' }); renderArchive(); };
  $('#new').onclick = () => { resetCreate(); setView('create'); };
  $('#exp').onclick = () => download(`filmsimulationen-${new Date().toISOString().slice(0, 10)}.json`, Archive.exportJSON());
  $('#imp').onclick = () => {
    const inp = $('#import-input');
    inp.onchange = async () => {
      try { const n = Archive.importJSON(await inp.files[0].text()); toast(t('{n} Rezepte importiert', { n })); renderArchive(); }
      catch (e) { toast(t('Import fehlgeschlagen: {msg}', { msg: e.message }), 'error'); }
      inp.value = '';
    };
    inp.click();
  };
  $('#results').addEventListener('click', e => {
    const fav = e.target.closest('[data-fav]');
    if (fav) {
      const r = Archive.get(fav.dataset.fav); r.favorite = !r.favorite; Archive.save(r); refresh(); return;
    }
    const card = e.target.closest('[data-id]');
    if (card) showDetail(card.dataset.id);
  });
}

function cardHTML(r) {
  const g = genreById(r.genre);
  return `<article class="card" data-id="${r.id}">
    <div class="card-img" style="${r.thumb ? `background-image:url('${r.thumb}')` : ''}"></div>
    <button class="fav ${r.favorite ? 'on' : ''}" data-fav="${r.id}" title="${t('Favorit')}">★</button>
    ${(r.cameraSlots || []).length ? `<span class="slot-badge">${r.cameraSlots.map(s => 'C' + s).join(' ')}</span>` : ''}
    <div class="card-body">
      <strong>${esc(r.name || t('Ohne Namen'))}</strong>
      <span class="sim">${simName(r.filmSim)}</span>
      <div class="meta"><span>${recipeCam(r).name}</span>${g ? `<span>${g.icon} ${t(g.name)}</span>` : ''}
        ${r.grain !== 'off' ? `<span>${t('Korn')}</span>` : ''}
        <span>WB ${sign(r.wbShiftR)}R ${sign(r.wbShiftB)}B</span></div>
      ${(r.tags || []).length ? `<div class="tags">${r.tags.map(x => `<span>#${esc(x)}</span>`).join('')}</div>` : ''}
    </div>
  </article>`;
}

function showDetail(id) {
  const r = Archive.get(id); if (!r) return;
  const g = genreById(r.genre);
  const rc = recipeCam(r);
  openModal(`
    <button class="close" data-close>×</button>
    <div class="detail">
      <div class="detail-img" style="${r.thumb ? `background-image:url('${r.thumb}')` : ''}"></div>
      <div class="detail-body">
        <h2>${esc(r.name)}</h2>
        <p class="sub">${simName(r.filmSim)} · ${rc.name}${g ? ` · ${g.icon} ${t(g.name)}` : ''} · ${t('erstellt {date}', { date: new Date(r.createdAt).toLocaleDateString(locale()) })}</p>
        ${r.notes ? `<p>${esc(r.notes)}</p>` : ''}
        ${(r.tags || []).length ? `<div class="tags">${r.tags.map(x => `<span>#${esc(x)}</span>`).join('')}</div>` : ''}
        <dl class="settings-table">${recipeSettings(r, rc).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
        <div class="actions wrap">
          <button class="accent" id="d-cam">${t('Auf Kamera übertragen')}</button>
          <button class="primary" id="d-edit">${t('Bearbeiten')}</button>
          <button class="ghost" id="d-dup">${t('Duplizieren')}</button>
          <button class="ghost" id="d-exp">${t('Exportieren')}</button>
          <button class="danger" id="d-del">${t('Löschen')}</button>
        </div>
      </div>
    </div>`, m => {
    $('#d-edit', m).onclick = () => editRecipe(r);
    $('#d-dup', m).onclick = () => {
      const c = { ...structuredClone(r), id: crypto.randomUUID(), name: r.name + ' ' + t('(Kopie)'), createdAt: Date.now(), cameraSlots: [] };
      Archive.save(c); closeModal(); renderArchive(); toast(t('Dupliziert'));
    };
    $('#d-exp', m).onclick = () => download(`${sanitizeName(r.name)}.json`, Archive.exportJSON([r.id]));
    $('#d-del', m).onclick = () => {
      if (!confirm(t('„{name}“ wirklich aus dem Archiv löschen?', { name: r.name }))) return;
      Archive.remove(r.id); closeModal(); renderArchive(); toast(t('Gelöscht'));
    };
    $('#d-cam', m).onclick = () => { state.pendingTransfer = r.id; closeModal(); setView('camera'); };
  });
}

// ───────────────────────── Kamera ─────────────────────────
function log(msg) {
  state.log.push(`${new Date().toLocaleTimeString(locale())}  ${msg}`);
  const el = $('#cam-log'); if (el) { el.textContent = state.log.join('\n'); el.scrollTop = el.scrollHeight; }
}
/** Profil der angeschlossenen Kamera (sonst das gewählte Modell) */
const connectedCam = () => state.camera?.profile || state.cam;

function renderCamera() {
  const cam = state.camera;
  const connected = !!cam?.connected;
  const recipes = Archive.all();
  const pending = state.pendingTransfer && Archive.get(state.pendingTransfer);
  const bridge = state.bridge;           // Status der nativen Mac-Brücke (oder null)
  const canConnect = !!bridge?.bridge;
  const ready = connected && cam.presetSupport;
  const prof = connectedCam();
  const detected = bridge?.found ? t('{name} erkannt', { name: esc(bridge.name || t('Fujifilm-Kamera')) }) : t('Keine Kamera erkannt');
  main.innerHTML = `
    <div class="camera-layout">
      <section>
        <h1>${t('Kamera')}</h1>
        ${!canConnect && state.bridgeChecked ? `<div class="alert error">${t('Die Kamera-Brücke läuft nicht. Bitte dieses Fenster schließen und das Programm über das Icon <b>Filmsimulation Studio</b> neu starten.')}</div>` : ''}
        <div class="conn-card ${ready ? 'ok' : connected ? 'warn' : ''}">
          <div>
            <strong>${connected ? t('Verbunden: {model}', { model: esc(cam.model) }) : t('Nicht verbunden')}</strong>
            <small>${connected
              ? (cam.presetSupport ? t('Custom-Settings C1–C7 sind lesbar und beschreibbar.') : t('Verbunden, aber C1–C7 sind gesperrt.'))
              : (bridge ? `${detected} · ${t('Verbindung über die Mac-Brücke')}` : t('Fujifilm-Kamera per USB-C anschließen und einschalten.'))}</small>
          </div>
          ${connected ? `<button class="ghost" id="disc">${t('Trennen')}</button>` : `<button class="primary" id="conn" ${canConnect && !state.busy ? '' : 'disabled'}>${t('Kamera verbinden')}</button>`}
        </div>

        ${connected && !cam.presetSupport ? modeHelpHTML(cam) : ''}

        ${ready ? `
          <div class="transfer">
            <h3>${t('Rezept übertragen')}</h3>
            <div class="transfer-row">
              <label class="field"><span>${t('Rezept aus dem Archiv')}</span>
                <select id="t-recipe"><option value="">${t('– wählen –')}</option>
                ${recipes.map(r => `<option value="${r.id}" ${pending?.id === r.id ? 'selected' : ''}>${esc(r.name)} · ${simName(r.filmSim)} · ${recipeCam(r).name}</option>`).join('')}
                </select></label>
              <label class="field"><span>${t('Ziel-Slot')}</span>
                <select id="t-slot">${[1, 2, 3, 4, 5, 6, 7].map(s => `<option value="${s}">C${s}${state.slots ? ' – ' + esc(state.slots[s - 1].recipe.name || t('leer')) : ''}</option>`).join('')}</select></label>
            </div>
            <button class="accent" id="t-go" ${state.busy ? 'disabled' : ''}>${t('Auf Kamera schreiben')}</button>
            <p class="hint">${t('Vor dem Schreiben wird der bisherige Slot-Inhalt automatisch gesichert und danach zurückgelesen, um die Übertragung zu prüfen. Rezepte für ein anderes Modell werden vorher an die {model} angepasst.', { model: prof.name })}</p>
          </div>
          <div class="slots">
            <div class="slots-head"><h3>${t('Custom-Settings auf der Kamera')}</h3>
              <button class="ghost small" id="scan" ${state.busy ? 'disabled' : ''}>${state.slots ? t('Neu einlesen') : t('Slots einlesen')}</button></div>
            ${state.slots ? `<div class="slot-list">${state.slots.map(s => `
              <div class="slot"><span class="slot-no">C${s.slot}</span>
                <div><strong>${esc(s.recipe.name || t('(ohne Namen)'))}</strong><small>${simName(s.recipe.filmSim)} · ${t('Korn')} ${grainName(s.recipe.grain, prof)} · L ${sign(s.recipe.highlight)} S ${sign(s.recipe.shadow)}</small></div>
                <button class="ghost small" data-import="${s.slot}">${t('Ins Archiv')}</button>
              </div>`).join('')}</div>` : `<p class="hint">${t('Noch nicht eingelesen.')}</p>`}
          </div>` : (pending ? `<div class="alert">${t('Bereit zur Übertragung: <b>{name}</b>. Verbinde jetzt die Kamera.', { name: esc(pending.name) })}</div>` : '')}

        <h3>${t('Protokoll')}</h3>
        <pre id="cam-log" class="log">${esc(state.log.join('\n')) || t('Noch keine Aktivität.')}</pre>
      </section>

      <aside class="help">
        <h3>${t('So klappt die Verbindung')}</h3>
        <ol>
          <li>${t('<b>USB-Modus der Kamera umstellen</b> (wichtig!): <b>MENU → Einrichtung (Schraubenschlüssel) → Verbindungs-Einstellung → Verbindungsmodus</b> auf <b>„USB RAW-KONV./BACKUP-WIEDERH.“</b> stellen. Im Kartenleser-Modus sperrt die Kamera C1–C7. Die Menübezeichnung kann je nach Modell leicht abweichen.')}</li>
          <li>${t('Kamera mit dem USB-C-Kabel (Datenkabel!) an den Mac anschließen und einschalten.')}</li>
          <li>${t('X Acquire, X RAW Studio und die Fotos-App schließen, falls sie geöffnet sind.')}</li>
          <li>${t('„Kamera verbinden“ klicken. Die App erkennt das Modell und liest C1–C7 aus.')}</li>
        </ol>
        <h3>${t('Welche Modelle?')}</h3>
        <ul class="support">
          <li><b>${t('Bestätigt')}</b> – ${t('X-Processor-5-Modelle (X-T5, X-H2/H2S, X-S20, X100VI, X-T50, X-M5, X-E5, GFX100 II …)')}</li>
          <li><b>${t('Wird beim Verbinden geprüft')}</b> – ${t('X-Trans IV (X-T4, X-Pro3, X100V, X-S10, X-E4, X-T30 II, X-T3 …) und X-Trans III')}</li>
          <li><b>${t('Nur Einstellkarte')}</b> – ${t('X-Trans II (X-T1, X-T10, X100T …): Werte von Hand eintragen')}</li>
        </ul>
        <div class="alert warn">${t('<b>Hinweis:</b> Die Übertragung nutzt eine inoffizielle, nicht von Fujifilm dokumentierte Schnittstelle (dieselbe wie FilmKit, MIT-Lizenz). Getestet an der X-T5. Jeder Slot wird vor dem Überschreiben gesichert und nach dem Schreiben geprüft – Nutzung auf eigenes Risiko.')}</div>
        ${backupsHTML(connected)}
      </aside>
    </div>`;

  $('#conn')?.addEventListener('click', connectCamera);
  $('#reconnect')?.addEventListener('click', async () => {
    try { await state.camera?.disconnect(); } catch {}
    state.camera = null; state.slots = null;
    connectCamera();
  });
  $('#disc')?.addEventListener('click', async () => { await state.camera.disconnect(); state.slots = null; renderCamera(); updateCounts(); });
  $('#scan')?.addEventListener('click', () => busy(async () => { state.slots = await state.camera.scanSlots(); }));
  $('#t-go')?.addEventListener('click', transfer);
  $$('[data-import]').forEach(b => b.addEventListener('click', () => {
    const s = state.slots[Number(b.dataset.import) - 1];
    const r = { ...s.recipe, name: s.recipe.name || t('C{slot} Import', { slot: s.slot }), tags: ['kamera-import'], cameraSlots: [s.slot], camera: prof.id };
    Archive.save(r); toast(t('„{name}“ ins Archiv übernommen', { name: r.name })); updateCounts();
  }));
  $$('[data-restore]').forEach(b => b.addEventListener('click', () => {
    const bk = Backups.all().find(x => x.id === b.dataset.restore);
    if (!confirm(t('Slot C{slot} mit der Sicherung „{name}“ vom {date} überschreiben?', { slot: bk.slot, name: bk.name || t('(ohne Namen)'), date: new Date(bk.at).toLocaleString(locale()) }))) return;
    busy(async () => { await state.camera.restoreRaw(bk.slot, rawFromJSON(bk.raw)); state.slots = await state.camera.scanSlots(); });
  }));
}

function modeHelpHTML(cam) {
  const prof = cam.profile;
  const unsure = prof && prof.transfer !== 'yes';
  return `<div class="alert error mode-help">
    <strong>${t('C1–C7 sind gesperrt – meist ist der USB-Modus falsch.')}</strong>
    <p>${t('Die Kamera meldet nur {n} Einstellungen und lehnt den Zugriff auf C1–C7 ab. Das passiert im Modus „Kartenleser“ bzw. Foto-Import.', { n: cam.propCount })}</p>
    <ol>
      <li>${t('An der Kamera: <b>MENU → Einrichtung (Schraubenschlüssel) → Verbindungs-Einstellung → Verbindungsmodus</b>')}</li>
      <li>${t('<b>„USB RAW-KONV./BACKUP-WIEDERH.“</b> wählen (englisch: <i>USB RAW CONV./BACKUP RESTORE</i>).')}</li>
      <li>${t('Kamera kurz aus- und wieder einschalten, Kabel bleibt dran.')}</li>
      <li>${t('Hier auf <b>Erneut verbinden</b> klicken.')}</li>
    </ol>
    ${unsure ? `<p>${t('Für die {model} ist die Übertragung per USB nicht bestätigt. Bleiben C1–C7 auch im richtigen Modus gesperrt, unterstützt das Modell den Zugriff nicht – dann die Einstellkarte des Rezepts verwenden und die Werte an der Kamera eintragen.', { model: prof.name })}</p>` : ''}
    <button class="primary" id="reconnect">${t('Erneut verbinden')}</button>
  </div>`;
}

function backupsHTML(connected) {
  const list = Backups.all();
  if (!list.length) return '';
  return `<h3>${t('Slot-Sicherungen')}</h3><div class="backups">${list.slice(0, 10).map(b => `
    <div class="backup"><div><strong>C${b.slot}: ${esc(b.name || t('(ohne Namen)'))}</strong>
      <small>${b.model ? esc(b.model) + ' · ' : ''}${new Date(b.at).toLocaleString(locale())} · ${t('vor „{name}“', { name: esc(b.replacedBy) })}</small></div>
      <button class="ghost small" data-restore="${b.id}" ${connected ? '' : 'disabled'}>${t('Wiederherstellen')}</button></div>`).join('')}</div>`;
}

async function busy(fn) {
  if (state.busy) return;
  state.busy = true; renderCamera();
  try { await fn(); }
  catch (e) { log('✗ ' + e.message); toast(e.message, 'error'); }
  finally { state.busy = false; renderCamera(); updateCounts(); }
}

async function connectCamera() {
  const cam = new FujiCamera(log);
  state.busy = true; renderCamera();
  try {
    await cam.connect();
    state.camera = cam;
    state.busy = false;
    // Modell erkennen und das Profil automatisch übernehmen
    if (cam.profile) {
      if (cam.profile.id !== state.cam.id) {
        setCameraModel(cam.profile.id, false);
        toast(t('{model} erkannt – Rezepte werden jetzt für dieses Modell erstellt', { model: cam.profile.name }));
      }
      log(t('Modellprofil: {model} ({gen})', { model: cam.profile.name, gen: cam.profile.label }));
    } else {
      log(t('Unbekanntes Modell „{model}“ – es wird das Profil {profile} verwendet.', { model: cam.model, profile: state.cam.name }));
    }
    renderCamera(); updateCounts();
    if (cam.presetSupport) busy(async () => { state.slots = await cam.scanSlots(); });
  } catch (e) {
    state.busy = false;
    log('✗ ' + e.message); toast(e.message, 'error');
    renderCamera();
  }
}

// Status der nativen Brücke regelmäßig abfragen, solange die Kamera-Ansicht offen ist
async function pollBridge() {
  if (state.view === 'camera' && !state.busy) {
    let st = null;
    try { st = await BridgeDevice.status(); } catch { st = null; }
    const before = JSON.stringify([state.bridge?.found, state.bridge?.usbProductId, state.bridge?.bridge]);
    const firstCheck = !state.bridgeChecked;
    state.bridge = st; state.bridgeChecked = true;
    // Kamera wurde abgesteckt oder umgeschaltet → Verbindung als getrennt markieren
    if (state.camera?.viaBridge && state.camera.connected && st && !st.sessionOpen) {
      state.camera.connected = false; state.slots = null; log(t('Verbindung zur Kamera beendet (abgesteckt oder Modus gewechselt)'));
      renderCamera(); updateCounts(); return setTimeout(pollBridge, 2500);
    }
    if (firstCheck || before !== JSON.stringify([st?.found, st?.usbProductId, st?.bridge])) renderCamera();
  }
  setTimeout(pollBridge, 2500);
}
pollBridge();

async function transfer() {
  const id = $('#t-recipe').value, slot = Number($('#t-slot').value);
  if (!id) return toast(t('Bitte ein Rezept wählen'), 'error');
  const original = Archive.get(id);
  const prof = connectedCam();
  const { recipe: r, changes } = adaptRecipe(original, prof);
  const current = state.slots?.[slot - 1]?.recipe.name;
  const lines = [t('„{name}“ in C{slot} schreiben?', { name: r.name, slot })];
  if (current) lines.push(t('Der bisherige Inhalt („{name}“) wird überschrieben, aber vorher gesichert.', { name: current }));
  if (changes.length) lines.push('', t('Anpassungen für die {model}:', { model: prof.name }), ...describeChanges(changes).map(x => '• ' + x));
  if (!confirm(lines.join('\n'))) return;
  busy(async () => {
    if (changes.length) log(t('Angepasst für {model}: {list}', { model: prof.name, list: describeChanges(changes).join(', ') }));
    const res = await state.camera.writeRecipe(slot, r, r.name);
    Backups.add({ slot, name: decodeName(res.backupRaw), replacedBy: r.name, raw: rawToJSON(res.backupRaw), model: state.camera.model });
    // Slot-Zuordnung im Archiv aktualisieren (ein Slot gehört nur einem Rezept)
    for (const other of Archive.all()) {
      if (other.id !== original.id && (other.cameraSlots || []).includes(slot)) { other.cameraSlots = other.cameraSlots.filter(s => s !== slot); Archive.save(other); }
    }
    original.cameraSlots = [...new Set([...(original.cameraSlots || []), slot])].sort();
    Archive.save(original);
    state.pendingTransfer = null;
    state.slots = await state.camera.scanSlots();
    if (res.mismatches.length || res.warnings.length) toast(t('Geschrieben, aber mit Abweichungen – siehe Protokoll'), 'error');
    else toast(t('✓ „{name}“ ist jetzt auf C{slot}', { name: res.name, slot }));
  });
}
function decodeName(raw) {
  try { const b = raw[0xD18D]; if (!b?.length) return ''; let s = ''; for (let i = 1; i + 1 < b.length; i += 2) { const c = b[i] | (b[i + 1] << 8); if (c) s += String.fromCharCode(c); } return s; }
  catch { return ''; }
}

renderHeader();
render();
loadPhotoCache();
