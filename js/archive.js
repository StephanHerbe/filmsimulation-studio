// Archiv: speichert Rezepte lokal im Browser (localStorage) + Export/Import als JSON-Datei.
import { t } from './i18n.js';
const KEY = 'fsg.recipes.v1';
const BACKUP_KEY = 'fsg.camera-backups.v1';

function read(key) {
  try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; }
}
function write(key, list) {
  try { localStorage.setItem(key, JSON.stringify(list)); }
  catch (e) { throw new Error(t('Speicher voll oder blockiert: {msg}', { msg: e.message })); }
}

export const Archive = {
  all() { return read(KEY); },
  get(id) { return read(KEY).find(r => r.id === id); },
  save(recipe) {
    const list = read(KEY);
    const i = list.findIndex(r => r.id === recipe.id);
    recipe.updatedAt = Date.now();
    if (i >= 0) list[i] = recipe; else list.unshift(recipe);
    write(KEY, list);
    return recipe;
  },
  remove(id) { write(KEY, read(KEY).filter(r => r.id !== id)); },
  exportJSON(ids) {
    const list = read(KEY).filter(r => !ids || ids.includes(r.id));
    return JSON.stringify({ format: 'fuji-filmsim-archive', version: 1, exportedAt: new Date().toISOString(), recipes: list }, null, 2);
  },
  importJSON(text) {
    const data = JSON.parse(text);
    const incoming = Array.isArray(data) ? data : data.recipes;
    if (!Array.isArray(incoming)) throw new Error(t('Keine Rezepte in der Datei gefunden'));
    const list = read(KEY);
    let added = 0;
    for (const r of incoming) {
      if (!r || !r.filmSim) continue;
      if (!r.id || list.some(x => x.id === r.id)) r.id = crypto.randomUUID();
      list.unshift(r); added++;
    }
    write(KEY, list);
    return added;
  },
};

export const Backups = {
  all() { return read(BACKUP_KEY); },
  add(entry) {
    const list = read(BACKUP_KEY);
    list.unshift({ id: crypto.randomUUID(), at: Date.now(), ...entry });
    write(BACKUP_KEY, list.slice(0, 40));
  },
};

/** Filtert + sortiert Rezepte gemäß Filterzustand. */
export function filterRecipes(list, f) {
  const q = (f.q || '').trim().toLowerCase();
  let out = list.filter(r => {
    if (q) {
      const hay = [r.name, r.notes, ...(r.tags || []), r.filmSim].join(' ').toLowerCase();
      if (!q.split(/\s+/).every(w => hay.includes(w))) return false;
    }
    if (f.genres?.length && !f.genres.includes(r.genre)) return false;
    if (f.sim && r.filmSim !== f.sim) return false;
    if (f.model && (r.camera || 'xt5') !== f.model) return false;   // ältere Rezepte entstanden für die X-T5
    if (f.color === 'color' && r.look?.mono) return false;
    if (f.color === 'mono' && !r.look?.mono) return false;
    if (f.grain === 'with' && r.grain === 'off') return false;
    if (f.grain === 'without' && r.grain !== 'off') return false;
    if (f.tone === 'warm' && !(r.wbShiftR - r.wbShiftB > 1)) return false;
    if (f.tone === 'cool' && !(r.wbShiftB - r.wbShiftR > 1)) return false;
    if (f.fav && !r.favorite) return false;
    if (f.onCamera && !(r.cameraSlots || []).length) return false;
    if (f.tag && !(r.tags || []).includes(f.tag)) return false;
    return true;
  });
  const sorts = {
    new: (a, b) => b.updatedAt - a.updatedAt,
    old: (a, b) => a.updatedAt - b.updatedAt,
    name: (a, b) => (a.name || '').localeCompare(b.name || '', 'de'),
  };
  return out.sort(sorts[f.sort] || sorts.new);
}
