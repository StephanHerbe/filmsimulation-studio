// Fujifilm-Kameramodelle (X-Serie und GFX) und ihre Bildeinstellungen.
// Die Ausstattung richtet sich nach Sensor/Prozessor-Generation plus modellspezifischen Ergänzungen
// (Stand der jeweils letzten Firmware). Beim Verbinden wird das Modell automatisch erkannt.

const BASE_II  = ['provia', 'velvia', 'astia', 'classicchrome', 'proneghi', 'pronegstd', 'mono', 'monoye', 'monor', 'monog', 'sepia'];
const ACROS    = ['acros', 'acrosye', 'acrosr', 'acrosg'];
const BASE_III = [...BASE_II, ...ACROS];

// Generationen: Wertebereiche und Funktionen
const GEN = {
  // X-Trans II (X-Processor II)
  g2:  { label: 'X-Trans II', grain: false, grainSize: false, cce: false, ccfxb: false, clarity: false, monoWC: false, monoMG: false,
         tone: { min: -2, max: 2, step: 1 }, adj: 2, drAuto: true, transfer: 'none' },
  // X-Trans III (X-Processor Pro)
  g3:  { label: 'X-Trans III', grain: true, grainSize: false, cce: false, ccfxb: false, clarity: false, monoWC: false, monoMG: false,
         tone: { min: -2, max: 4, step: 1 }, adj: 4, drAuto: true, transfer: 'unlikely' },
  // X-Trans IV, 1. Welle (X-T3, X-T30)
  g4a: { label: 'X-Trans IV', grain: true, grainSize: false, cce: true, ccfxb: false, clarity: false, monoWC: true, monoMG: false,
         tone: { min: -2, max: 4, step: 1 }, adj: 4, drAuto: true, transfer: 'maybe' },
  // X-Trans IV, ab X-Pro3 (halbe Schritte, Klarheit, FX Blau, Korngröße)
  g4b: { label: 'X-Trans IV', grain: true, grainSize: true, cce: true, ccfxb: true, clarity: true, monoWC: true, monoMG: true,
         tone: { min: -2, max: 4, step: 0.5 }, adj: 4, drAuto: true, transfer: 'maybe' },
  // X-Trans V / GFX mit X-Processor 5
  g5:  { label: 'X-Processor 5', grain: true, grainSize: true, cce: true, ccfxb: true, clarity: true, monoWC: true, monoMG: true,
         tone: { min: -2, max: 4, step: 0.5 }, adj: 4, drAuto: true, transfer: 'yes' },
};

const S4A = [...BASE_III, 'eterna'];
const S4B = [...S4A, 'classicneg'];
const S4C = [...S4B, 'eternabb'];
const S4D = [...S4C, 'nostalgicneg'];
const S5  = [...S4D, 'realaace'];

const m = (id, name, gen, sims, extra = {}) => ({ id, name, gen, sims, ...GEN[gen], ...extra });

export const CAMERAS = [
  // X-Processor 5
  m('xt5',      'X-T5',          'g5', S5),
  m('xh2',      'X-H2',          'g5', S5),
  m('xh2s',     'X-H2S',         'g5', S5),
  m('xs20',     'X-S20',         'g5', S5),
  m('x100vi',   'X100VI',        'g5', S5),
  m('xt50',     'X-T50',         'g5', S5),
  m('xm5',      'X-M5',          'g5', S5),
  m('xe5',      'X-E5',          'g5', S5),
  m('xt30iii',  'X-T30 III',     'g5', S5),
  m('gfx100ii', 'GFX100 II',     'g5', S5),
  m('gfx100sii','GFX100S II',    'g5', S5),
  m('gfx100rf', 'GFX100RF',      'g5', S5),
  m('gfxeterna','GFX ETERNA 55', 'g5', S5),
  // X-Trans IV ab X-Pro3
  m('xpro3',    'X-Pro3',        'g4b', S4B),
  m('x100v',    'X100V',         'g4b', S4B),
  m('xt4',      'X-T4',          'g4b', S4C),
  m('xs10',     'X-S10',         'g4b', S4C),
  m('xe4',      'X-E4',          'g4b', S4C),
  m('xt30ii',   'X-T30 II',      'g4b', S4C),
  m('gfx100s',  'GFX100S',       'g4b', S4D),
  m('gfx50sii', 'GFX50S II',     'g4b', S4D),
  m('gfx100',   'GFX100',        'g4b', S4C),
  // X-Trans IV, 1. Welle
  m('xt3',      'X-T3',          'g4a', S4A),
  m('xt30',     'X-T30',         'g4a', S4A),
  // X-Trans III
  m('xh1',      'X-H1',          'g3', [...BASE_III, 'eterna']),
  m('xpro2',    'X-Pro2',        'g3', BASE_III),
  m('xt2',      'X-T2',          'g3', BASE_III),
  m('xt20',     'X-T20',         'g3', BASE_III),
  m('x100f',    'X100F',         'g3', BASE_III),
  m('xe3',      'X-E3',          'g3', BASE_III),
  m('gfx50s',   'GFX 50S',       'g3', BASE_III),
  m('gfx50r',   'GFX 50R',       'g3', BASE_III),
  // X-Trans II
  m('xt1',      'X-T1',          'g2', BASE_II),
  m('xt10',     'X-T10',         'g2', BASE_II),
  m('xe2s',     'X-E2S',         'g2', BASE_II),
  m('x100t',    'X100T',         'g2', BASE_II),
  m('x70',      'X70',           'g2', BASE_II),
];

export const cameraById = id => CAMERAS.find(c => c.id === id) || CAMERAS[0];

/** Ordnet den von der Kamera gemeldeten Modellnamen (z. B. "X-T5") einem Profil zu. */
export function cameraFromModelName(name) {
  const norm = s => String(s || '').toUpperCase().replace(/FUJIFILM/g, '').replace(/[^A-Z0-9]/g, '');
  const n = norm(name);
  if (!n) return null;
  // längster Treffer zuerst (X-T30 II vor X-T30, GFX100S II vor GFX100S)
  return [...CAMERAS].sort((a, b) => norm(b.name).length - norm(a.name).length).find(c => n === norm(c.name))
    || [...CAMERAS].sort((a, b) => norm(b.name).length - norm(a.name).length).find(c => n.startsWith(norm(c.name))) || null;
}

/** Wertebereiche eines Modells (überschreibt die Standardbereiche). */
export function cameraRanges(cam) {
  return {
    highlight: cam.tone, shadow: cam.tone,
    color:     { min: -cam.adj, max: cam.adj, step: 1 },
    sharpness: { min: -cam.adj, max: cam.adj, step: 1 },
    nr:        { min: -cam.adj, max: cam.adj, step: 1 },
    clarity:   { min: -5, max: 5, step: 1 },
    wbShiftR:  { min: -9, max: 9, step: 1 },
    wbShiftB:  { min: -9, max: 9, step: 1 },
    monoWC:    { min: -9, max: 9, step: 1 },
    monoMG:    { min: -9, max: 9, step: 1 },
    wbKelvin:  { min: 2500, max: 10000, step: 100 },
  };
}

// Ähnlichste Ersatz-Simulation, falls ein Modell eine Simulation nicht hat
const FALLBACK = {
  realaace: ['provia', 'proneghi'], nostalgicneg: ['classicneg', 'astia', 'pronegstd'], eternabb: ['classicchrome', 'eterna'],
  classicneg: ['classicchrome', 'proneghi'], eterna: ['pronegstd', 'classicchrome'],
  acros: ['mono'], acrosye: ['monoye'], acrosr: ['monor'], acrosg: ['monog'],
};

/**
 * Passt ein Rezept an die Möglichkeiten eines Modells an.
 * Gibt { recipe, changes } zurück – changes beschreibt, was angepasst wurde (Schlüssel für i18n).
 */
export function adaptRecipe(r, cam) {
  const out = { ...r };
  const changes = [];
  if (!cam.sims.includes(out.filmSim)) {
    const alt = (FALLBACK[out.filmSim] || []).find(s => cam.sims.includes(s)) || (r.look?.mono ? 'mono' : 'provia');
    changes.push({ key: 'sim', from: out.filmSim, to: alt });
    out.filmSim = alt;
  }
  const off = (k, label) => { if (out[k] && out[k] !== 'off') { changes.push({ key: label }); out[k] = 'off'; } };
  if (!cam.grain) off('grain', 'grain');
  else if (!cam.grainSize && /large/.test(out.grain)) { out.grain = out.grain.replace('large', 'small'); changes.push({ key: 'grainSize' }); }
  if (!cam.cce) off('ccEffect', 'cce');
  if (!cam.ccfxb) off('ccFxBlue', 'ccfxb');
  if (!cam.clarity && out.clarity) { out.clarity = 0; changes.push({ key: 'clarity' }); }
  if (!cam.monoWC && out.monoWC) { out.monoWC = 0; changes.push({ key: 'monoWC' }); }
  if (!cam.monoMG && out.monoMG) { out.monoMG = 0; changes.push({ key: 'monoMG' }); }
  if (!cam.drAuto && out.dr === 0xFFFF) out.dr = 100;
  const rg = cameraRanges(cam);
  for (const k of ['highlight', 'shadow', 'color', 'sharpness', 'nr']) {
    const q = rg[k], v = out[k];
    const nv = Math.max(q.min, Math.min(q.max, Math.round(v / q.step) * q.step));
    if (nv !== v) { out[k] = nv; changes.push({ key: 'range', field: k, from: v, to: nv }); }
  }
  return { recipe: out, changes };
}
