// Vorschau-Engine: rendert ein Fuji-Rezept näherungsweise auf ein Bild.
//
// Aufbau:
//  1. Farbteil als 3D-LUT (25³): sRGB → linear → Weißabgleich → OKLab →
//     Filmsimulation (Gradation, Farbbänder, Split-Toning) → Lichter/Schatten/DR →
//     Farbe → Color Chrome → zurück nach sRGB. Die LUT wird pro Rezept gecacht.
//  2. Ortsabhängige Effekte: Klarheit (lokaler Kontrast), Schärfe, Filmkorn.
// Das ist eine Annäherung an die Kamera-JPEG-Engine, keine exakte Reproduktion.
import { simById, WB_MODES } from './recipe.js';

// ── Charakter der Filmsimulationen ──────────────────────────────────────────
// OKLab-Farbwinkel (Grad): Rot ≈ 25, Haut/Orange ≈ 55, Gelb ≈ 100, Grün ≈ 140,
// Cyan ≈ 200, Blau ≈ 262, Magenta ≈ 330.
// bands: { h: Zentrum, w: Breite, dh: Farbtonverschiebung°, s: Sättigung ±, l: Helligkeit ± }
// sh/hl: Tönung (a, b in OKLab) für Schatten bzw. Lichter
const PROFILES = {
  provia: { sat: 1.0, con: 0.12, toe: 0.02, bands: [
    { h: 262, w: 40, s: 0.05 }] },
  velvia: { sat: 1.38, con: 0.32, toe: 0.04, bands: [
    { h: 25, w: 35, s: 0.12, dh: 4 }, { h: 140, w: 45, s: 0.22, dh: -4, l: -0.015 },
    { h: 262, w: 40, s: 0.18, l: -0.03 }, { h: 55, w: 25, s: -0.08, dh: -5 }], hl: [0.004, -0.002] },
  astia: { sat: 1.08, con: 0.0, toe: 0.0, bands: [
    { h: 55, w: 30, s: -0.06, l: 0.015 }, { h: 262, w: 45, s: 0.12, l: 0.01 }, { h: 140, w: 40, s: 0.06 }],
    hl: [0.004, 0.006] },
  classicchrome: { sat: 0.78, con: 0.24, toe: 0.03, bands: [
    { h: 25, w: 35, s: -0.22, dh: 8 }, { h: 55, w: 25, s: -0.08 }, { h: 100, w: 35, s: -0.2, dh: 4 },
    { h: 140, w: 45, s: -0.25, dh: -14 }, { h: 230, w: 60, s: -0.25, dh: -22, l: -0.02 }],
    sh: [-0.012, -0.012], hl: [0.003, 0.01] },
  proneghi: { sat: 0.94, con: 0.18, toe: 0.01, bands: [
    { h: 55, w: 30, l: 0.012, s: -0.03 }, { h: 262, w: 40, s: 0.04 }] },
  pronegstd: { sat: 0.84, con: -0.08, toe: -0.02, lift: 0.015, bands: [
    { h: 55, w: 30, s: -0.06, l: 0.012 }, { h: 140, w: 45, s: -0.12, dh: 4 }, { h: 262, w: 40, s: -0.05 }] },
  classicneg: { sat: 0.9, con: 0.34, toe: 0.05, bands: [
    { h: 25, w: 30, s: 0.05, dh: -7 }, { h: 55, w: 25, s: -0.05, dh: -3 }, { h: 100, w: 30, s: -0.1, dh: -6 },
    { h: 140, w: 45, s: -0.12, dh: 18 }, { h: 262, w: 45, s: -0.12, dh: -10, l: -0.015 }],
    sh: [-0.016, -0.004], hl: [0.012, 0.012] },
  nostalgicneg: { sat: 0.98, con: 0.04, toe: -0.01, lift: 0.008, bands: [
    { h: 25, w: 30, s: 0.06, dh: 3 }, { h: 55, w: 30, s: 0.08, dh: -2 }, { h: 100, w: 30, s: 0.06, dh: -6 },
    { h: 262, w: 45, s: -0.1, dh: -6 }], sh: [0.002, 0.006], hl: [0.008, 0.026] },
  eterna: { sat: 0.6, con: -0.22, toe: -0.03, lift: 0.03, bands: [
    { h: 55, w: 30, s: -0.06 }, { h: 140, w: 45, s: -0.2, dh: 10 }, { h: 230, w: 60, s: -0.05, dh: -12 }],
    sh: [-0.014, -0.01], hl: [0.003, 0.006] },
  realaace: { sat: 1.06, con: 0.18, toe: 0.02, bands: [
    { h: 55, w: 30, s: -0.02, l: 0.006 }, { h: 140, w: 45, s: 0.04 }, { h: 262, w: 40, s: 0.06 }] },
  eternabb: { sat: 0.4, con: 0.46, toe: 0.07, bands: [
    { h: 55, w: 30, s: 0.05 }], sh: [-0.004, -0.006], hl: [0.002, 0.006] },
};
// Monochrom: Gewichtung der Farbkanäle (Filter) + Grundkontrast
const MONO = {
  acros:  { w: [0.27, 0.62, 0.11], con: 0.2, toe: 0.04 }, acrosye: { w: [0.4, 0.56, 0.04], con: 0.22, toe: 0.04 },
  acrosr: { w: [0.65, 0.34, 0.01], con: 0.3, toe: 0.06 }, acrosg:  { w: [0.2, 0.72, 0.08], con: 0.2, toe: 0.04 },
  mono:   { w: [0.27, 0.62, 0.11], con: 0.06, toe: 0 },  monoye:  { w: [0.4, 0.56, 0.04], con: 0.08, toe: 0 },
  monor:  { w: [0.65, 0.34, 0.01], con: 0.14, toe: 0.02 }, monog:  { w: [0.2, 0.72, 0.08], con: 0.06, toe: 0 },
  sepia:  { w: [0.27, 0.62, 0.11], con: 0.06, toe: 0, sepia: true },
};

// ── Farbraum-Helfer ─────────────────────────────────────────────────────────
const toLin = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const toSrgb = c => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = x => { x = clamp01(x); return x * x * (3 - 2 * x); };

function linToOklab(r, g, b) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function oklabToLin(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}
// Gamut-Mapping: Chroma reduzieren, bis die Farbe in sRGB passt (statt hart zu clippen)
function oklabToSrgbSafe(L, a, b) {
  L = clamp01(L);
  let rgb = oklabToLin(L, a, b);
  if (rgb[0] < -0.001 || rgb[1] < -0.001 || rgb[2] < -0.001 || rgb[0] > 1.001 || rgb[1] > 1.001 || rgb[2] > 1.001) {
    let lo = 0, hi = 1;
    for (let i = 0; i < 8; i++) {
      const k = (lo + hi) / 2, t = oklabToLin(L, a * k, b * k);
      if (t[0] < 0 || t[1] < 0 || t[2] < 0 || t[0] > 1 || t[1] > 1 || t[2] > 1) hi = k; else lo = k;
    }
    rgb = oklabToLin(L, a * lo, b * lo);
  }
  return [toSrgb(clamp01(rgb[0])), toSrgb(clamp01(rgb[1])), toSrgb(clamp01(rgb[2]))];
}
const hueDist = (a, b) => { let d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
const bandW = (h, band) => { const d = hueDist(h, band.h) / band.w; return d >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * d); };

// ── Gradationskurve auf OKLab-L (Mittelgrau ≈ 0.6) ─────────────────────────
function makeToneCurve(p, r) {
  const pivot = 0.6, drShoulder = { 100: 0, 200: 0.5, 400: 1, 65535: 0.5 }[r.dr] ?? 0.5;
  return L => {
    let x = L;
    // Film-S-Kurve um Mittelgrau
    const sig = (v, k) => { // Kontrastfunktion mit fixem Pivot
      if (v < pivot) { const u = v / pivot; return pivot * Math.pow(u, 1 + k); }
      const u = (1 - v) / (1 - pivot); return 1 - (1 - pivot) * Math.pow(u, 1 + k);
    };
    x = sig(x, p.con * 0.9);
    // Fußpunkt (Schwarzdichte) der Simulation
    x = x - p.toe * (1 - smooth(x / 0.35)) * x * 1.5;
    // Lichter-/Schatten-Ton (je Schritt merklich, wie in der Kamera)
    const hlW = smooth((x - 0.45) / 0.45) * (1 - smooth((x - 0.93) / 0.07) * 0.6);
    x += r.highlight * 0.028 * hlW * (x > 0.6 ? 1 : 0.6);
    const shW = (1 - smooth(x / 0.55)) * smooth(x / 0.08);
    x -= r.shadow * 0.03 * shW;
    // Dynamikbereich: DR200/400 schützt Lichter (weichere Schulter)
    if (drShoulder) {
      const k = smooth((x - 0.72) / 0.28);
      x -= drShoulder * 0.05 * k * (x - 0.6);
    }
    // Matter Look (angehobene Schwärzen)
    x = (p.lift || 0) + x * (1 - (p.lift || 0));
    return clamp01(x);
  };
}

// ── Farbtransformation eines Pixels (für die LUT) ───────────────────────────
function makeColorFn(r) {
  const sim = simById(r.filmSim);
  const wb = WB_MODES.find(w => w.id === r.wbMode) || WB_MODES[0];
  const temp = r.wbMode === 'kelvin' ? (r.wbKelvin - 5500) / 4500 : wb.temp;
  // Weißabgleich in linearem Licht (höhere Kelvin-Einstellung = wärmeres Bild)
  const wR = Math.exp(0.32 * temp) * (1 + 0.04 * r.wbShiftR);
  const wB = Math.exp(-0.42 * temp) * (1 + 0.045 * r.wbShiftB);
  const wG = (1 - 0.01 * (r.wbShiftR + r.wbShiftB)) * (r.wbMode.startsWith('fluor') ? 1.03 : 1);

  const cce = { off: 0, weak: 0.5, strong: 1 }[r.ccEffect];
  const ccb = { off: 0, weak: 0.5, strong: 1 }[r.ccFxBlue];

  if (sim.mono) {
    const M = MONO[sim.id];
    const curve = makeToneCurve({ con: M.con, toe: M.toe }, r);
    const ta = (r.monoMG || 0) * 0.0028 + (r.monoWC || 0) * 0.0012;
    const tb = (r.monoWC || 0) * 0.0042 - (r.monoMG || 0) * 0.0012;
    return (R, G, B) => {
      const lr = toLin(R) * wR, lg = toLin(G) * wG, lb = toLin(B) * wB;
      let Y = M.w[0] * lr + M.w[1] * lg + M.w[2] * lb;
      let L = Math.cbrt(Math.max(0, Y));
      // Color Chrome bei S/W: mehr Tonwerttrennung in gesättigten Farben
      if (cce) { const [, a, b] = linToOklab(lr, lg, lb); L -= cce * 0.05 * Math.min(1, Math.hypot(a, b) * 5) * L; }
      L = curve(L);
      const mid = Math.sin(Math.PI * L);
      let a = ta * mid, b = tb * mid;
      if (M.sepia) { a += 0.018 * mid; b += 0.05 * mid; }
      return oklabToSrgbSafe(L, a, b);
    };
  }

  const P = PROFILES[sim.id] || PROFILES.provia;
  const curve = makeToneCurve(P, r);
  const satGlobal = P.sat * (1 + 0.075 * r.color);
  const sh = P.sh || [0, 0], hl = P.hl || [0, 0];

  return (R, G, B) => {
    const lr = toLin(R) * wR, lg = toLin(G) * wG, lb = toLin(B) * wB;
    let [L, a, b] = linToOklab(lr, lg, lb);
    let C = Math.hypot(a, b), h = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;

    // Farbbänder der Simulation
    let dh = 0, ds = 0, dl = 0;
    for (const band of P.bands) {
      const w = bandW(h, band);
      if (!w) continue;
      dh += (band.dh || 0) * w; ds += (band.s || 0) * w; dl += (band.l || 0) * w;
    }
    const cw = Math.min(1, C * 8); // Effekte nur bei echten Farben, nicht bei Grautönen
    h += dh * cw; L += dl * cw;
    C *= Math.max(0, 1 + ds);

    // Gradation; Chroma folgt der Helligkeitsänderung teilweise (wie bei Film)
    const L0 = Math.max(L, 1e-4), L1 = curve(L);
    C *= Math.pow(L1 / L0, 0.5) * (1 + P.con * 0.12);
    L = L1;

    // Sättigung (Simulation + Farbe)
    C *= satGlobal;

    // Color Chrome Effekt: kräftige Farben dunkler und dichter
    if (cce && C > 0.06) {
      const k = cce * Math.min(1, (C - 0.06) * 6);
      L -= 0.06 * k * L; C *= 1 + 0.06 * k;
    }
    // Color Chrome FX Blau: Blautöne tiefer
    if (ccb) {
      const k = ccb * bandW(h, { h: 255, w: 50 }) * Math.min(1, C * 7);
      L -= 0.07 * k * L; C *= 1 + 0.1 * k;
    }

    const hr = h * Math.PI / 180;
    a = C * Math.cos(hr); b = C * Math.sin(hr);
    // Split-Toning der Simulation
    const shw = 1 - smooth(L / 0.6), hlw = smooth((L - 0.55) / 0.4);
    a += sh[0] * shw + hl[0] * hlw;
    b += sh[1] * shw + hl[1] * hlw;
    return oklabToSrgbSafe(L, a, b);
  };
}

// ── 3D-LUT ──────────────────────────────────────────────────────────────────
const N = 25;
const lutCache = new Map();
const colorKey = r => [r.filmSim, r.wbMode, r.wbKelvin, r.wbShiftR, r.wbShiftB, r.dr, r.highlight, r.shadow,
  r.color, r.ccEffect, r.ccFxBlue, r.monoWC, r.monoMG].join('|');

function getLUT(r) {
  const key = colorKey(r);
  let lut = lutCache.get(key);
  if (lut) return lut;
  const fn = makeColorFn(r);
  lut = new Float32Array(N * N * N * 3);
  let o = 0;
  for (let bi = 0; bi < N; bi++) for (let gi = 0; gi < N; gi++) for (let ri = 0; ri < N; ri++) {
    const [R, G, B] = fn(ri / (N - 1), gi / (N - 1), bi / (N - 1));
    lut[o++] = R * 255; lut[o++] = G * 255; lut[o++] = B * 255;
  }
  if (lutCache.size > 24) lutCache.delete(lutCache.keys().next().value);
  lutCache.set(key, lut);
  return lut;
}

function applyLUT(s, d, lut) {
  const S = (N - 1) / 255, NN = N * N;
  for (let i = 0; i < s.length; i += 4) {
    const fr = s[i] * S, fg = s[i + 1] * S, fb = s[i + 2] * S;
    const r0 = fr | 0, g0 = fg | 0, b0 = fb | 0;
    const r1 = r0 < N - 1 ? 1 : 0, g1 = g0 < N - 1 ? N : 0, b1 = b0 < N - 1 ? NN : 0;
    const tr = fr - r0, tg = fg - g0, tb = fb - b0;
    const base = (b0 * NN + g0 * N + r0);
    for (let c = 0; c < 3; c++) {
      const p000 = lut[base * 3 + c], p100 = lut[(base + r1) * 3 + c];
      const p010 = lut[(base + g1) * 3 + c], p110 = lut[(base + g1 + r1) * 3 + c];
      const p001 = lut[(base + b1) * 3 + c], p101 = lut[(base + b1 + r1) * 3 + c];
      const p011 = lut[(base + b1 + g1) * 3 + c], p111 = lut[(base + b1 + g1 + r1) * 3 + c];
      const x00 = p000 + (p100 - p000) * tr, x10 = p010 + (p110 - p010) * tr;
      const x01 = p001 + (p101 - p001) * tr, x11 = p011 + (p111 - p011) * tr;
      const y0 = x00 + (x10 - x00) * tg, y1 = x01 + (x11 - x01) * tg;
      d[i + c] = y0 + (y1 - y0) * tb;
    }
    d[i + 3] = 255;
  }
}

// ── Ortsabhängige Effekte ───────────────────────────────────────────────────
// Schneller Box-Blur (3 Durchgänge ≈ Gauß) auf einer Float-Ebene
function boxBlur(src, w, h, radius) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src);
  // Laufende Summe entlang einer Linie (start = erster Index, step = Abstand)
  const pass = (from, to, horiz) => {
    const len = horiz ? w : h, lines = horiz ? h : w, r = radius, inv = 1 / (2 * r + 1);
    const step = horiz ? 1 : w, last = len - 1;
    for (let line = 0; line < lines; line++) {
      const start = horiz ? line * w : line;
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += from[start + (k < 0 ? 0 : k > last ? last : k) * step];
      for (let k = 0; k < len; k++) {
        to[start + k * step] = acc * inv;
        const add = k + r + 1, sub = k - r;
        acc += from[start + (add > last ? last : add) * step] - from[start + (sub < 0 ? 0 : sub) * step];
      }
    }
  };
  for (let i = 0; i < 3; i++) { pass(out, tmp, true); pass(tmp, out, false); }
  return out;
}

function applyDetail(d, w, h, r) {
  const clarity = r.clarity || 0, sharp = r.sharpness || 0;
  if (!clarity && !sharp) return;
  const Y = new Float32Array(w * h);
  for (let i = 0, p = 0; p < Y.length; i += 4, p++) Y[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  const delta = new Float32Array(Y.length);
  if (clarity) {
    const big = boxBlur(Y, w, h, Math.max(4, Math.round(Math.max(w, h) / 90)));
    for (let p = 0; p < Y.length; p++) {
      const y = Y[p] / 255, mid = 4 * y * (1 - y); // vor allem Mitteltöne
      delta[p] += (Y[p] - big[p]) * clarity * 0.09 * mid;
    }
  }
  if (sharp) {
    const small = boxBlur(Y, w, h, 1);
    const amt = sharp > 0 ? sharp * 0.14 : sharp * 0.09;
    for (let p = 0; p < Y.length; p++) delta[p] += (Y[p] - small[p]) * amt;
  }
  for (let i = 0, p = 0; p < Y.length; i += 4, p++) {
    const k = delta[p];
    d[i] += k; d[i + 1] += k; d[i + 2] += k;
  }
}

// Kornfeld in Bildgröße: Zufallsgitter mit Zellgröße "cell", bilinear interpoliert
// (keine Kacheln, keine Nähte). Wird pro Bildgröße + Korngröße gecacht.
const grainCache = new Map();
function grainField(w, h, cell) {
  const key = w + 'x' + h + '@' + cell.toFixed(2);
  let f = grainCache.get(key);
  if (f) return f;
  const gw = Math.ceil(w / cell) + 2, gh = Math.ceil(h / cell) + 2;
  const grid = new Float32Array(gw * gh);
  let seed = 987654321;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
  for (let i = 0; i < grid.length; i++) grid[i] = rnd() + rnd() + rnd() - 1.5; // ~gaußförmig
  f = new Float32Array(w * h);
  let sum2 = 0;
  for (let y = 0, p = 0; y < h; y++) {
    const gy = y / cell, y0 = gy | 0, ty = gy - y0;
    for (let x = 0; x < w; x++, p++) {
      const gx = x / cell, x0 = gx | 0, tx = gx - x0, o = y0 * gw + x0;
      const a = grid[o] + (grid[o + 1] - grid[o]) * tx;
      const b = grid[o + gw] + (grid[o + gw + 1] - grid[o + gw]) * tx;
      const v = a + (b - a) * ty;
      f[p] = v; sum2 += v * v;
    }
  }
  const inv = 1 / Math.sqrt(sum2 / f.length);
  for (let p = 0; p < f.length; p++) f[p] *= inv;
  if (grainCache.size > 8) grainCache.delete(grainCache.keys().next().value);
  grainCache.set(key, f);
  return f;
}

function applyGrain(d, w, h, r) {
  if (r.grain === 'off') return;
  const strong = r.grain.startsWith('strong'), large = r.grain.endsWith('large');
  // Korngröße relativ zur Bildgröße, damit Vorschau und Großansicht gleich wirken
  const base = Math.max(w, h) / 1500;
  const fine = grainField(w, h, Math.max(1, base * 1.2));
  const coarse = large ? grainField(w, h, Math.max(1.5, base * 2.6)) : null;
  const amp = strong ? 10 : 6;
  for (let p = 0, i = 0; p < fine.length; p++, i += 4) {
    const n = coarse ? coarse[p] * 0.75 + fine[p] * 0.45 : fine[p];
    const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
    const a = amp * n * (0.25 + 3 * lum * (1 - lum)); // in Mitteltönen am stärksten
    d[i] += a; d[i + 1] += a; d[i + 2] += a;
  }
}

/** Rendert ein Rezept auf src (ImageData) und gibt neue ImageData zurück. */
export function renderRecipe(src, r) {
  const { width: w, height: h } = src;
  const buf = new Float32Array(w * h * 4);
  applyLUT(src.data, buf, getLUT(r));
  applyDetail(buf, w, h, r);
  applyGrain(buf, w, h, r);
  const out = new ImageData(w, h);
  out.data.set(buf); // Uint8ClampedArray rundet und begrenzt automatisch
  return out;
}

/** Lädt ein Bild (URL oder File) als ImageData mit max. Breite. */
export function loadImageData(source, maxW = 1800) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      resolve(scaleImage(img, img.naturalWidth, img.naturalHeight, maxW));
      if (source instanceof Blob) URL.revokeObjectURL(img.src);
    };
    img.onerror = () => reject(new Error('Bild konnte nicht geladen werden'));
    img.src = source instanceof Blob ? URL.createObjectURL(source) : source;
  });
}

function scaleImage(drawable, sw, sh, maxW) {
  const k = Math.min(1, maxW / Math.max(sw, sh)); // begrenzt die lange Kante
  const w = Math.round(sw * k), h = Math.round(sh * k);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(drawable, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

/** Verkleinert ImageData (für schnelle Vorschau). */
export function downscale(imageData, maxW) {
  if (Math.max(imageData.width, imageData.height) <= maxW) return imageData;
  const c = document.createElement('canvas');
  c.width = imageData.width; c.height = imageData.height;
  c.getContext('2d').putImageData(imageData, 0, 0);
  return scaleImage(c, c.width, c.height, maxW);
}

/** Erzeugt ein kleines JPEG-Vorschaubild eines Rezepts. */
export function makeThumb(src, recipe, w = 480) {
  const small = downscale(src, w);
  const out = renderRecipe(small, recipe);
  const c = document.createElement('canvas');
  c.width = out.width; c.height = out.height;
  c.getContext('2d').putImageData(out, 0, 0);
  return c.toDataURL('image/jpeg', 0.8);
}
