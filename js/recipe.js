// Rezept-Modell, Standard-Wertebereiche und die Ableitung eines Fuji-Rezepts
// aus den wahrnehmungsorientierten Look-Reglern. Modellspezifisches steht in cameras.js.
import { t } from './i18n.js';

export const FILM_SIMS = [
  // feat: Charakter der Simulation im Raum der Look-Regler (sat, con, warm, tint, fade)
  { id: 'provia',        name: 'Provia / Standard',     code: 0x01, mono: false, feat: { sat: 0,   con: 0,   warm: 0,   tint: 0,   fade: 0  } },
  { id: 'velvia',        name: 'Velvia / Vivid',        code: 0x02, mono: false, feat: { sat: 45,  con: 25,  warm: 5,   tint: 5,   fade: 0  } },
  { id: 'astia',         name: 'Astia / Soft',          code: 0x03, mono: false, feat: { sat: 10,  con: -12, warm: 8,   tint: 3,   fade: 5  } },
  { id: 'classicchrome', name: 'Classic Chrome',        code: 0x0B, mono: false, feat: { sat: -28, con: 15,  warm: -8,  tint: -5,  fade: 0  } },
  { id: 'proneghi',      name: 'PRO Neg. Hi',           code: 0x04, mono: false, feat: { sat: -8,  con: 10,  warm: 0,   tint: 0,   fade: 0  } },
  { id: 'pronegstd',     name: 'PRO Neg. Std',          code: 0x05, mono: false, feat: { sat: -15, con: -20, warm: 0,   tint: 0,   fade: 12 } },
  { id: 'classicneg',    name: 'Classic Neg.',          code: 0x11, mono: false, feat: { sat: -15, con: 25,  warm: -4,  tint: -12, fade: 0  } },
  { id: 'nostalgicneg',  name: 'Nostalgic Neg.',        code: 0x13, mono: false, feat: { sat: -5,  con: -5,  warm: 25,  tint: 5,   fade: 5  } },
  { id: 'eterna',        name: 'Eterna / Cinema',       code: 0x10, mono: false, feat: { sat: -35, con: -30, warm: -5,  tint: -5,  fade: 30 } },
  { id: 'eternabb',      name: 'Eterna Bleach Bypass',  code: 0x12, mono: false, feat: { sat: -60, con: 35,  warm: -5,  tint: 0,   fade: 0  } },
  { id: 'realaace',      name: 'Reala Ace',             code: 0x14, mono: false, feat: { sat: 8,   con: 12,  warm: 0,   tint: 0,   fade: 0  } },
  { id: 'acros',         name: 'Acros',                 code: 0x0C, mono: true },
  { id: 'acrosye',       name: 'Acros + Ye-Filter',     code: 0x0D, mono: true },
  { id: 'acrosr',        name: 'Acros + R-Filter',      code: 0x0E, mono: true },
  { id: 'acrosg',        name: 'Acros + G-Filter',      code: 0x0F, mono: true },
  { id: 'mono',          name: 'Monochrom',             code: 0x06, mono: true },
  { id: 'monoye',        name: 'Monochrom + Ye-Filter', code: 0x07, mono: true },
  { id: 'monor',         name: 'Monochrom + R-Filter',  code: 0x08, mono: true },
  { id: 'monog',         name: 'Monochrom + G-Filter',  code: 0x09, mono: true },
  { id: 'sepia',         name: 'Sepia',                 code: 0x0A, mono: true },
];
export const simById = id => FILM_SIMS.find(s => s.id === id) || FILM_SIMS[0];
export const simByCode = code => FILM_SIMS.find(s => s.code === code);

export const GRAIN = [
  { id: 'off',         name: 'Aus',            code: 1 },
  { id: 'weak-small',  name: 'Schwach / Klein', code: 2 },
  { id: 'weak-large',  name: 'Schwach / Groß',  code: 4 },
  { id: 'strong-small',name: 'Stark / Klein',   code: 3 },
  { id: 'strong-large',name: 'Stark / Groß',    code: 5 },
];
export const EFFECT = [
  { id: 'off', name: 'Aus', code: 1 },
  { id: 'weak', name: 'Schwach', code: 2 },
  { id: 'strong', name: 'Stark', code: 3 },
];
export const WB_MODES = [
  { id: 'auto',         name: 'Auto',                 code: 0x0002, temp: 0 },
  { id: 'autowhite',    name: 'Auto (Weiß-Priorität)', code: 0x8020, temp: -0.05 },
  { id: 'ambience',     name: 'Auto (Ambiente)',      code: 0x8021, temp: 0.12 },
  { id: 'daylight',     name: 'Tageslicht',           code: 0x0004, temp: 0 },
  { id: 'shade',        name: 'Schatten',             code: 0x8006, temp: 0.3 },
  { id: 'fluor1',       name: 'Leuchtstoff 1',        code: 0x8001, temp: -0.25 },
  { id: 'fluor2',       name: 'Leuchtstoff 2',        code: 0x8002, temp: -0.15 },
  { id: 'fluor3',       name: 'Leuchtstoff 3',        code: 0x8003, temp: -0.35 },
  { id: 'incandescent', name: 'Glühlampe',            code: 0x0006, temp: -0.6 },
  { id: 'underwater',   name: 'Unterwasser',          code: 0x0008, temp: 0.2 },
  { id: 'kelvin',       name: 'Farbtemperatur (K)',   code: 0x8007, temp: null },
];
export const DR = [
  { id: 0xFFFF, name: 'DR Auto' },
  { id: 100, name: 'DR100' },
  { id: 200, name: 'DR200 (ab ISO 320)' },
  { id: 400, name: 'DR400 (ab ISO 640)' },
];
// High-ISO-NR: Fuji-eigene Kodierung (UI-Wert -> Rohwert)
export const NR_CODES = { '-4': 0x8000, '-3': 0x7000, '-2': 0x4000, '-1': 0x3000, '0': 0x2000, '1': 0x1000, '2': 0x0000, '3': 0x6000, '4': 0x5000 };

export const RANGES = {
  highlight: { min: -2, max: 4, step: 0.5 },
  shadow:    { min: -2, max: 4, step: 0.5 },
  color:     { min: -4, max: 4, step: 1 },
  sharpness: { min: -4, max: 4, step: 1 },
  nr:        { min: -4, max: 4, step: 1 },
  clarity:   { min: -5, max: 5, step: 1 },
  wbShiftR:  { min: -9, max: 9, step: 1 },
  wbShiftB:  { min: -9, max: 9, step: 1 },
  monoWC:    { min: -9, max: 9, step: 1 },
  monoMG:    { min: -9, max: 9, step: 1 },
  wbKelvin:  { min: 2500, max: 10000, step: 100 },
};

export const DEFAULT_LOOK = {
  saturation: 0, contrast: 0, warmth: 0, tint: 0, highlights: 0, shadows: 0,
  fade: 0, grain: 0, softness: 0, chrome: 0, mono: false, monoFilter: 'ye', monoTone: 0,
};

export const LOOK_CONTROLS = [
  { key: 'saturation', label: 'Farbintensität', left: 'gedeckt', right: 'kräftig', group: 'Farbe' },
  { key: 'warmth',     label: 'Farbtemperatur', left: 'kühl', right: 'warm', group: 'Farbe' },
  { key: 'tint',       label: 'Tönung',         left: 'grün', right: 'magenta', group: 'Farbe' },
  { key: 'chrome',     label: 'Farbtiefe',      left: 'neutral', right: 'satt', group: 'Farbe', min: 0 },
  { key: 'contrast',   label: 'Kontrast',       left: 'weich', right: 'hart', group: 'Licht' },
  { key: 'highlights', label: 'Lichter',        left: 'gedämpft', right: 'strahlend', group: 'Licht' },
  { key: 'shadows',    label: 'Schatten',       left: 'offen', right: 'tief', group: 'Licht' },
  { key: 'fade',       label: 'Filmischer Matt-Look', left: 'klar', right: 'matt', group: 'Licht', min: 0 },
  { key: 'grain',      label: 'Filmkorn',       left: 'kein', right: 'stark', group: 'Textur', min: 0 },
  { key: 'softness',   label: 'Detailzeichnung', left: 'knackig', right: 'weich', group: 'Textur' },
];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const roundStep = (v, step) => Math.round(v / step) * step;
const fit = (key, v) => { const r = RANGES[key]; return clamp(roundStep(v, r.step), r.min, r.max); };

/** Ableitung: Look-Regler + Genre -> Fuji-Rezept */
export function deriveRecipe(look, genre, cam = null) {
  const g = genre?.camera || {};
  const L = { ...DEFAULT_LOOK, ...look };
  const r = {
    grain: 'off', ccEffect: 'off', ccFxBlue: 'off',
    wbMode: g.wbMode || 'auto', wbKelvin: 5500, wbShiftR: 0, wbShiftB: 0,
    dr: g.dr || 200, highlight: 0, shadow: 0, color: 0,
    sharpness: 0, nr: g.nr ?? -4, clarity: 0, monoWC: 0, monoMG: 0,
  };

  let feat;
  if (L.mono) {
    const filt = L.monoFilter || 'ye';
    r.filmSim = filt === 'none' ? 'acros' : filt === 'sepia' ? 'sepia' : 'acros' + filt;
    feat = { sat: 0, con: 10, warm: 0, tint: 0, fade: 0 };
    r.monoWC = fit('monoWC', L.monoTone / 11);
    r.monoMG = fit('monoMG', L.tint / 11);
    r.color = 0;
  } else {
    // Nächstgelegene Filmsimulation im Look-Raum suchen (+ Genre-Vorliebe)
    const w = { sat: 1, con: 0.8, warm: 0.5, tint: 0.4, fade: 1.3 };
    const want = { sat: L.saturation, con: L.contrast, warm: L.warmth, tint: L.tint, fade: L.fade };
    let best = null, bestScore = Infinity;
    for (const s of FILM_SIMS.filter(s => !s.mono && (!cam || cam.sims.includes(s.id)))) {
      let d = 0;
      for (const k in w) d += w[k] * (want[k] - s.feat[k]) ** 2;
      d = Math.sqrt(d) - (g.simBias?.[s.id] || 0);
      if (d < bestScore) { bestScore = d; best = s; }
    }
    r.filmSim = best.id;
    feat = best.feat;
    r.color = fit('color', (L.saturation - feat.sat) / 20);
  }

  // Tonwerte: Kontrast-Rest + Lichter/Schatten, Matt-Look öffnet die Schatten
  const conRes = L.contrast - feat.con;
  const fadeRes = Math.max(0, L.fade - feat.fade);
  r.highlight = fit('highlight', conRes / 45 + L.highlights / 40 - fadeRes / 90);
  r.shadow = fit('shadow', conRes / 45 + L.shadows / 40 - fadeRes / 35);

  // Weißabgleich-Verschiebung aus Wärme / Tönung
  if (!L.mono) {
    const warmRes = L.warmth - feat.warm;
    const tintRes = L.tint - feat.tint;
    r.wbShiftR = fit('wbShiftR', warmRes / 11 + tintRes / 22);
    r.wbShiftB = fit('wbShiftB', -warmRes / 11 + tintRes / 22);
  }

  // Korn
  const gr = L.grain;
  r.grain = gr < 12 ? 'off' : gr < 35 ? 'weak-small' : gr < 58 ? 'weak-large' : gr < 80 ? 'strong-small' : 'strong-large';

  // Farbtiefe -> Color Chrome Effekte
  const ch = L.chrome + (g.chromeBoost || 0);
  if (!L.mono) {
    r.ccEffect = ch < 25 ? 'off' : ch < 65 ? 'weak' : 'strong';
    r.ccFxBlue = ch + (g.blueBoost || 0) < 45 ? 'off' : ch + (g.blueBoost || 0) < 80 ? 'weak' : 'strong';
  } else {
    r.ccEffect = ch < 40 ? 'off' : ch < 75 ? 'weak' : 'strong';
  }

  // Detailzeichnung -> Schärfe + Klarheit
  r.sharpness = fit('sharpness', (g.sharpness || 0) - L.softness / 28);
  r.clarity = fit('clarity', -L.softness / 30);

  return r;
}

export function emptyRecipe() {
  return {
    id: crypto.randomUUID(), name: '', genre: null, tags: [], notes: '', favorite: false,
    createdAt: Date.now(), updatedAt: Date.now(), look: { ...DEFAULT_LOOK },
    filmSim: 'provia', grain: 'off', ccEffect: 'off', ccFxBlue: 'off',
    wbMode: 'auto', wbKelvin: 5500, wbShiftR: 0, wbShiftB: 0, dr: 200,
    highlight: 0, shadow: 0, color: 0, sharpness: 0, nr: -4, clarity: 0, monoWC: 0, monoMG: 0,
    thumb: null, cameraSlots: [], camera: null,
  };
}

const sign = v => (v > 0 ? '+' : '') + v;

/** Menschenlesbare Einstellungsliste (auch für manuelle Eingabe an der Kamera) */
export function grainName(id, cam) {
  const g = GRAIN.find(x => x.id === id);
  if (cam && !cam.grainSize && id !== 'off') return t(id.startsWith('weak') ? 'Schwach' : 'Stark');
  return t(g.name);
}
export function recipeSettings(r, cam = null) {
  const sim = simById(r.filmSim);
  const wb = WB_MODES.find(w => w.id === r.wbMode);
  const has = f => !cam || cam[f];
  const rows = [[t('Filmsimulation'), t(sim.name)]];
  if (sim.mono && (has('monoWC') || has('monoMG'))) {
    rows.push([t('Monochrom-Farbe'), [has('monoWC') ? `WC ${sign(r.monoWC)}` : '', has('monoMG') ? `MG ${sign(r.monoMG)}` : ''].filter(Boolean).join(' · ')]);
  }
  if (has('grain')) rows.push([t('Korn-Effekt'), grainName(r.grain, cam)]);
  if (has('cce')) rows.push([t('Color Chrome Effekt'), t(EFFECT.find(x => x.id === r.ccEffect).name)]);
  if (has('ccfxb')) rows.push([t('Color Chrome FX Blau'), t(EFFECT.find(x => x.id === r.ccFxBlue).name)]);
  rows.push(
    [t('Weißabgleich'), (r.wbMode === 'kelvin' ? `${r.wbKelvin} K` : t(wb.name)) + `, R ${sign(r.wbShiftR)} / B ${sign(r.wbShiftB)}`],
    [t('Dynamikbereich'), r.dr === 0xFFFF ? 'DR Auto' : 'DR' + r.dr],
    [t('Lichter'), sign(r.highlight)],
    [t('Schatten'), sign(r.shadow)],
  );
  if (!sim.mono) rows.push([t('Farbe'), sign(r.color)]);
  rows.push([t('Schärfe'), sign(r.sharpness)], [t('High-ISO-NR'), sign(r.nr)]);
  if (has('clarity')) rows.push([t('Klarheit'), sign(r.clarity)]);
  return rows;
}
