// Sprachumschaltung Deutsch / Englisch. Schlüssel ist der deutsche Text,
// die englische Übersetzung steht in i18n-en.js. Platzhalter: {name}.
import { EN } from './i18n-en.js';

const SETTINGS_KEY = 'fsg.settings.v1';
export const Settings = {
  get() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); } catch {}
    return { lang: (navigator.language || 'de').toLowerCase().startsWith('de') ? 'de' : 'en', camera: 'xt5', ...s };
  },
  set(patch) { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...this.get(), ...patch })); },
};

let lang = Settings.get().lang;
document.documentElement.lang = lang;

export const getLang = () => lang;
export const locale = () => (lang === 'en' ? 'en-GB' : 'de-AT');
export function setLang(l) {
  lang = l === 'en' ? 'en' : 'de';
  Settings.set({ lang });
  document.documentElement.lang = lang;
}

const missing = new Set();
export function t(s, vars) {
  let out = s;
  if (lang === 'en') {
    if (s in EN) out = EN[s];
    else if (!missing.has(s)) { missing.add(s); console.warn('[i18n] fehlt:', s); }
  }
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  return out;
}
window.__i18nMissing = missing;
