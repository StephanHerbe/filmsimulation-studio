// Lesen/Schreiben der Custom-Setting-Slots C1–C7 über PTP-Eigenschaften.
// Eigenschafts-Codes nach dem Open-Source-Projekt FilmKit (MIT, eggricesoy/filmkit).
import { BridgeDevice, packString, packInt, unpackInt, Reader } from './ptp.js';
import { FILM_SIMS, GRAIN, EFFECT, WB_MODES, NR_CODES, simById, emptyRecipe } from './recipe.js';
import { cameraFromModelName } from './cameras.js';
import { t } from './i18n.js';

export const P = {
  Slot: 0xD18C, Name: 0xD18D, ImageSize: 0xD18E, Quality: 0xD18F, DR: 0xD190, Unk191: 0xD191,
  FilmSim: 0xD192, MonoWC: 0xD193, MonoMG: 0xD194, Grain: 0xD195, CCE: 0xD196, CCFXB: 0xD197,
  SmoothSkin: 0xD198, WB: 0xD199, WBShiftR: 0xD19A, WBShiftB: 0xD19B, Kelvin: 0xD19C,
  Highlight: 0xD19D, Shadow: 0xD19E, Color: 0xD19F, Sharpness: 0xD1A0, NR: 0xD1A1, Clarity: 0xD1A2,
  LongExpNR: 0xD1A3, ColorSpace: 0xD1A4, Unk1A5: 0xD1A5,
};
const SIGNED = new Set([P.MonoWC, P.MonoMG, P.WBShiftR, P.WBShiftB, P.Highlight, P.Shadow, P.Color, P.Sharpness, P.Clarity]);
const READ_ORDER = [P.Name, P.ImageSize, P.Quality, P.DR, P.Unk191, P.FilmSim, P.MonoWC, P.MonoMG, P.Grain, P.CCE, P.CCFXB,
  P.SmoothSkin, P.WB, P.WBShiftR, P.WBShiftB, P.Kelvin, P.Highlight, P.Shadow, P.Color, P.Sharpness, P.NR, P.Clarity,
  P.LongExpNR, P.ColorSpace, P.Unk1A5];

const sleep = ms => new Promise(r => setTimeout(r, ms));
const hex = n => '0x' + n.toString(16).toUpperCase();
const NR_FROM_RAW = Object.fromEntries(Object.entries(NR_CODES).map(([k, v]) => [v, Number(k)]));

export class FujiCamera {
  constructor(log) { this.log = log; this.ptp = null; this.connected = false; }

  async connect() {
    // Nur über die native Mac-Brücke (ImageCaptureCore). WebUSB scheitert auf dem Mac am
    // Systemdienst ptpcamerad und wird deshalb nicht mehr verwendet.
    if (!(await BridgeDevice.available())) {
      throw new Error(t('Die Kamera-Brücke ist nicht erreichbar. Bitte dieses Fenster schließen und das Programm über das Icon „Filmsimulation Studio“ neu starten.'));
    }
    this.viaBridge = true;
    this.ptp = new BridgeDevice(this.log);
    this.log(t('Verbinde über die native Mac-Brücke …'));
    const info = await this.ptp.connect();
    this.connected = true;
    this.model = info.model;
    this.firmware = info.version;
    this.propCount = info.props.length;
    this.profile = cameraFromModelName(info.model);   // Modellprofil (null = unbekanntes Modell)
    this.log(t('Verbunden: {maker} {model} (Firmware {fw}), {n} Eigenschaften gemeldet', { maker: info.manufacturer, model: info.model, fw: info.version, n: info.props.length }));
    // Prüfen, ob die Custom-Slots tatsächlich lesbar sind (nicht nur, ob sie gemeldet werden)
    this.presetSupport = info.props.includes(P.Slot);
    if (!this.presetSupport) {
      try { await this.ptp.getProp(P.Slot); this.presetSupport = true; } catch { /* nicht verfügbar */ }
    }
    if (!this.presetSupport) {
      this.log(t('✗ Die Kamera erlaubt in diesem USB-Modus keinen Zugriff auf C1–C7 (Eigenschaft 0xD18C nicht unterstützt).'));
      this.log(t('  → An der Kamera den Verbindungsmodus auf „USB RAW-KONV./BACKUP-WIEDERH.“ stellen und neu verbinden.'));
    }
    return info;
  }
  async disconnect() { await this.ptp.disconnect(); this.connected = false; this.log(t('Verbindung getrennt')); }

  async selectSlot(slot) {
    await this.ptp.setProp(P.Slot, packInt(slot, 2));
    await sleep(120);
  }

  /** Liest alle Rohwerte eines Slots (für Backup + Anzeige). */
  async readSlotRaw(slot) {
    await this.selectSlot(slot);
    const raw = {};
    for (const code of READ_ORDER) {
      try { raw[code] = await this.ptp.getProp(code); }
      catch (e) { /* manche Eigenschaften sind je nach Simulation nicht lesbar */ }
    }
    return raw;
  }

  async scanSlots() {
    let original = null;
    try { original = unpackInt(await this.ptp.getProp(P.Slot), false); } catch {}
    const slots = [];
    for (let s = 1; s <= 7; s++) {
      const raw = await this.readSlotRaw(s);
      slots.push({ slot: s, raw, recipe: decodePreset(raw) });
      this.log(t('C{slot} gelesen: {name}', { slot: s, name: slots.at(-1).recipe.name || t('(ohne Namen)') }));
    }
    if (original >= 1 && original <= 7) await this.selectSlot(original).catch(() => {});
    return slots;
  }

  /** Schreibt ein Rezept in einen Slot. Gibt Backup + Prüfergebnis zurück. */
  async writeRecipe(slot, recipe, name) {
    this.log(t('Sichere aktuellen Inhalt von C{slot} …', { slot }));
    const backupRaw = await this.readSlotRaw(slot);
    const values = encodeRecipe(recipe);
    const sim = simById(recipe.filmSim);

    await this.selectSlot(slot);
    const cleanName = sanitizeName(name || recipe.name);
    await this.ptp.setProp(P.Name, packString(cleanName));
    this.log(t('Name „{name}“ geschrieben', { name: cleanName }));

    const order = [P.DR, P.FilmSim, P.MonoWC, P.MonoMG, P.Grain, P.CCE, P.CCFXB, P.WB, P.Kelvin,
      P.WBShiftR, P.WBShiftB, P.Highlight, P.Shadow, P.Color, P.Sharpness, P.NR, P.Clarity];
    const written = [], warnings = [];
    for (const code of order) {
      if (!(code in values)) continue;
      // Monochrom-Tönung nur bei S/W-Simulationen – dort aber immer (auch 0), damit keine alten Werte bleiben
      if ((code === P.MonoWC || code === P.MonoMG) && !sim.mono) continue;
      if (code === P.Color && sim.mono) continue;
      if (code === P.Kelvin && recipe.wbMode !== 'kelvin') continue;
      const size = backupRaw[code]?.byteLength || 2;
      const bytes = packInt(values[code], size);
      try {
        // X-T5: „Korn aus“ merkt sich die letzte Korngröße (6 = klein, 7 = groß).
        // Vorher „schwach/klein“ setzen, damit immer derselbe Wert (6) gespeichert wird.
        if (code === P.Grain && values[code] === 1) await this.ptp.setProp(code, packInt(2, size));
        await this.ptp.setProp(code, bytes);
        written.push([code, bytes]);
      } catch (e) {
        warnings.push(`${hex(code)}: ${e.message}`);
        this.log(t('⚠ {code} nicht geschrieben: {msg}', { code: hex(code), msg: e.message }));
      }
    }

    // Kontrolle durch Zurücklesen
    await sleep(150);
    const mismatches = [];
    const readName = new Reader(await this.ptp.getProp(P.Name)).str();
    if (readName !== cleanName) mismatches.push(`${t('Name')} („${readName}“)`);
    for (const [code, bytes] of written) {
      try {
        const back = await this.ptp.getProp(code);
        const same = back.byteLength === bytes.byteLength && back.every((b, i) => b === bytes[i]);
        // X-T5: „Korn aus“ wird als 1 geschrieben, aber als 6 bzw. 7 gespeichert
        const grainOff = code === P.Grain && unpackInt(bytes, false) === 1 && [6, 7].includes(unpackInt(back, false));
        if (!same && !grainOff) mismatches.push(t('{code} (geschrieben {a}, gelesen {b})', { code: hex(code), a: unpackInt(bytes, SIGNED.has(code)), b: unpackInt(back, SIGNED.has(code)) }));
      } catch { mismatches.push(hex(code) + ' ' + t('(nicht lesbar)')); }
    }
    this.log(mismatches.length ? t('⚠ Abweichungen beim Zurücklesen: {list}', { list: mismatches.join(', ') }) : t('✓ C{slot} geschrieben und überprüft', { slot }));
    return { backupRaw, warnings, mismatches, name: cleanName };
  }

  /** Stellt einen gesicherten Rohzustand wieder her. */
  // Abhängigkeiten der X-T5 (an der Kamera ermittelt):
  //  • Monochrom-Tönung (D193/D194) nur schreibbar, solange eine S/W-Simulation aktiv ist
  //  • Kelvin (D19C) nur schreibbar, solange Weißabgleich = Farbtemperatur (0x8007) aktiv ist
  //  • Korn 6/7 („aus“ mit gemerkter Größe) nur über „schwach/klein bzw. groß“ → „aus“ erreichbar
  async restoreRaw(slot, raw) {
    await this.selectSlot(slot);
    const u16 = v => packInt(v, 2);
    const set = async (code, bytes) => {
      try { await this.ptp.setProp(code, bytes); } catch (e) { this.log(`⚠ ${hex(code)}: ${e.message}`); }
    };
    if (raw[P.Name]) await set(P.Name, raw[P.Name]);
    if (raw[P.MonoWC] && raw[P.MonoMG]) {
      await set(P.FilmSim, u16(0x0C));                // kurz Acros, damit die Tönung schreibbar ist
      await set(P.MonoWC, raw[P.MonoWC]); await set(P.MonoMG, raw[P.MonoMG]);
    }
    if (raw[P.FilmSim]) await set(P.FilmSim, raw[P.FilmSim]);
    if (raw[P.Kelvin]) {
      await set(P.WB, u16(0x8007));                   // kurz Farbtemperatur, damit Kelvin schreibbar ist
      await set(P.Kelvin, raw[P.Kelvin]);
    }
    if (raw[P.WB]) await set(P.WB, raw[P.WB]);
    if (raw[P.Grain]) {
      const g = unpackInt(raw[P.Grain], false);
      if (g === 6 || g === 7) { await set(P.Grain, u16(g === 6 ? 2 : 4)); await set(P.Grain, u16(1)); }
      else await set(P.Grain, raw[P.Grain]);
    }
    for (const code of [P.DR, P.CCE, P.CCFXB, P.WBShiftR, P.WBShiftB, P.Highlight, P.Shadow, P.Color, P.Sharpness, P.NR, P.Clarity]) {
      if (raw[code]) await set(code, raw[code]);
    }
    // Kontrolle
    const diffs = [];
    for (const code of READ_ORDER) {
      if (!raw[code] || [P.ImageSize, P.Quality, P.Unk191, P.SmoothSkin, P.LongExpNR, P.ColorSpace, P.Unk1A5].includes(code)) continue;
      try {
        const back = await this.ptp.getProp(code);
        if (back.length !== raw[code].length || back.some((b, i) => b !== raw[code][i])) diffs.push(hex(code));
      } catch { diffs.push(hex(code)); }
    }
    this.log(diffs.length ? t('⚠ C{slot} wiederhergestellt, Abweichungen: {list}', { slot, list: diffs.join(', ') }) : t('✓ C{slot} exakt aus der Sicherung wiederhergestellt', { slot }));
  }
}

export function sanitizeName(s) {
  // Kamera-Display: ASCII, max. 25 Zeichen
  return (s || 'Rezept').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss').replace(/[^\x20-\x7E]/g, '').trim().slice(0, 25) || 'Rezept';
}

export function encodeRecipe(r) {
  const sim = simById(r.filmSim);
  const v = {};
  v[P.DR] = r.dr;
  v[P.FilmSim] = sim.code;
  v[P.MonoWC] = Math.round(r.monoWC * 10);
  v[P.MonoMG] = Math.round(r.monoMG * 10);
  v[P.Grain] = GRAIN.find(g => g.id === r.grain).code;
  v[P.CCE] = EFFECT.find(e => e.id === r.ccEffect).code;
  v[P.CCFXB] = EFFECT.find(e => e.id === r.ccFxBlue).code;
  v[P.WB] = WB_MODES.find(w => w.id === r.wbMode).code;
  v[P.Kelvin] = r.wbKelvin;
  v[P.WBShiftR] = r.wbShiftR;
  v[P.WBShiftB] = r.wbShiftB;
  v[P.Highlight] = Math.round(r.highlight * 10);
  v[P.Shadow] = Math.round(r.shadow * 10);
  v[P.Color] = Math.round(r.color * 10);
  v[P.Sharpness] = Math.round(r.sharpness * 10);
  v[P.NR] = NR_CODES[String(r.nr)];
  v[P.Clarity] = Math.round(r.clarity * 10);
  return v;
}

export function decodePreset(raw) {
  const r = emptyRecipe();
  const num = (code, signed) => raw[code] && raw[code].byteLength ? unpackInt(raw[code], signed ?? SIGNED.has(code)) : null;
  r.name = raw[P.Name] ? new Reader(raw[P.Name]).str() : '';
  const sim = FILM_SIMS.find(s => s.code === num(P.FilmSim));
  if (sim) r.filmSim = sim.id;
  r.look.mono = !!sim?.mono;
  const dr = num(P.DR, false); if ([100, 200, 400, 0xFFFF].includes(dr)) r.dr = dr;
  r.grain = GRAIN.find(g => g.code === num(P.Grain))?.id || 'off';   // X-T5 meldet „aus“ als 6 oder 7
  r.ccEffect = EFFECT.find(e => e.code === num(P.CCE))?.id || 'off';
  r.ccFxBlue = EFFECT.find(e => e.code === num(P.CCFXB))?.id || 'off';
  const wb = num(P.WB, false);
  r.wbMode = WB_MODES.find(w => w.code === (wb & 0xFFFF))?.id || 'auto';
  r.wbKelvin = num(P.Kelvin, false) || 5500;
  r.wbShiftR = num(P.WBShiftR) ?? 0;
  r.wbShiftB = num(P.WBShiftB) ?? 0;
  const t10 = c => (num(c) ?? 0) / 10;
  r.highlight = t10(P.Highlight); r.shadow = t10(P.Shadow); r.color = t10(P.Color);
  r.sharpness = t10(P.Sharpness); r.clarity = t10(P.Clarity);
  r.monoWC = t10(P.MonoWC); r.monoMG = t10(P.MonoMG);
  r.nr = NR_FROM_RAW[num(P.NR, false)] ?? -4;
  return r;
}

// Backups enthalten Uint8Arrays -> serialisierbar machen
export const rawToJSON = raw => Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.from(v)]));
export const rawFromJSON = obj => Object.fromEntries(Object.entries(obj).map(([k, v]) => [Number(k), new Uint8Array(v)]));
