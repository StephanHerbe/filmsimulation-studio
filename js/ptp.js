// Minimaler PTP-Client für Fujifilm-Kameras (Befehle laufen über die native Mac-Brücke).
import { t } from './i18n.js';
export const FUJI_VENDOR_ID = 0x04CB;

const OP = { GetDeviceInfo: 0x1001, OpenSession: 0x1002, CloseSession: 0x1003, GetDevicePropValue: 0x1015, SetDevicePropValue: 0x1016 };
const TYPE = { Command: 1, Data: 2, Response: 3, Event: 4 };

export const RESPONSE_TEXT = {
  0x2001: 'OK', 0x2002: 'Allgemeiner Fehler', 0x2003: 'Sitzung nicht geöffnet', 0x2005: 'Nicht unterstützt',
  0x2019: 'Kamera beschäftigt', 0x200A: 'Eigenschaft nicht unterstützt', 0x201B: 'Ungültiger Parameter',
  0x201C: 'Ungültiger Wert', 0x201E: 'Sitzung bereits offen', 0x201D: 'Ungültiger Parameter',
};

export class PTPError extends Error {
  constructor(code, op) {
    super(t('{err} (0x{code}) bei 0x{op}', { err: t(RESPONSE_TEXT[code] || 'Fehler'), code: code.toString(16), op: op.toString(16) }));
    this.code = code;
  }
}

const withTimeout = (p, ms, what) => Promise.race([
  p, new Promise((_, rej) => setTimeout(() => rej(new Error(`Zeitüberschreitung: ${what}`)), ms)),
]);

export class PTPDevice {
  constructor(log = () => {}) { this.log = log; this.device = null; this.tid = 0; }

  static supported() { return 'usb' in navigator; }

  async connect() {
    this.device = await navigator.usb.requestDevice({ filters: [{ vendorId: FUJI_VENDOR_ID }] });
    await this._open();
    await this._openSession();
    this.info = await this.getDeviceInfo();
    return this.info;
  }

  async _open() {
    const d = this.device;
    if (!d.opened) await d.open();
    if (!d.configuration) await d.selectConfiguration(1);
    // Still-Image-Interface (Klasse 6) bevorzugen
    const iface = d.configuration.interfaces.find(i => i.alternate.interfaceClass === 6) || d.configuration.interfaces[0];
    this.ifaceNum = iface.interfaceNumber;
    try { await d.claimInterface(this.ifaceNum); }
    catch (e) {
      throw new Error('USB-Schnittstelle belegt. Unter macOS hält meist „ptpcamerad“ (Fotos/Digitale Bilder) die Kamera fest – siehe Hinweise unten. (' + e.message + ')');
    }
    for (const ep of iface.alternate.endpoints) {
      if (ep.type === 'bulk' && ep.direction === 'in') this.epIn = ep.endpointNumber;
      if (ep.type === 'bulk' && ep.direction === 'out') this.epOut = ep.endpointNumber;
    }
    if (!this.epIn || !this.epOut) throw new Error('Keine PTP-Bulk-Endpunkte gefunden');
  }

  async _openSession() {
    this.tid = 0;
    const res = await this.transaction(OP.OpenSession, [1], null, true);
    if (res.code === 0x201E) {
      this.log('Sitzung war noch offen – wird neu aufgebaut');
      await this.transaction(OP.CloseSession, [], null, true);
      this.tid = 0;
      const r2 = await this.transaction(OP.OpenSession, [1], null, true);
      if (r2.code !== 0x2001) throw new PTPError(r2.code, OP.OpenSession);
    } else if (res.code !== 0x2001) throw new PTPError(res.code, OP.OpenSession);
  }

  async disconnect() {
    if (!this.device) return;
    try { await this.transaction(OP.CloseSession, [], null, true); } catch {}
    try { await this.device.releaseInterface(this.ifaceNum); } catch {}
    try { await this.device.close(); } catch {}
    this.device = null;
  }

  _container(type, code, tid, payload) {
    const buf = new Uint8Array(12 + payload.byteLength);
    const v = new DataView(buf.buffer);
    v.setUint32(0, buf.byteLength, true); v.setUint16(4, type, true);
    v.setUint16(6, code, true); v.setUint32(8, tid, true);
    buf.set(new Uint8Array(payload.buffer || payload, payload.byteOffset || 0, payload.byteLength), 12);
    return buf;
  }

  async _readContainer() {
    let res = await withTimeout(this.device.transferIn(this.epIn, 512 * 1024), 8000, 'Antwort der Kamera');
    let bytes = new Uint8Array(res.data.buffer, res.data.byteOffset, res.data.byteLength);
    if (bytes.byteLength === 0) { // Zero-Length-Packet überspringen
      res = await withTimeout(this.device.transferIn(this.epIn, 512 * 1024), 8000, 'Antwort der Kamera');
      bytes = new Uint8Array(res.data.buffer, res.data.byteOffset, res.data.byteLength);
    }
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const len = v.getUint32(0, true);
    const chunks = [bytes];
    let got = bytes.byteLength;
    while (got < len) {
      const r = await withTimeout(this.device.transferIn(this.epIn, 512 * 1024), 8000, 'Daten der Kamera');
      const b = new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength);
      chunks.push(b); got += b.byteLength;
    }
    const all = new Uint8Array(got);
    let o = 0; for (const c of chunks) { all.set(c, o); o += c.byteLength; }
    const dv = new DataView(all.buffer);
    return { type: dv.getUint16(4, true), code: dv.getUint16(6, true), tid: dv.getUint32(8, true), payload: all.slice(12, len) };
  }

  /** Führt eine PTP-Transaktion aus. dataOut: Uint8Array oder null. */
  async transaction(op, params = [], dataOut = null, allowError = false) {
    const tid = ++this.tid;
    const p = new DataView(new ArrayBuffer(params.length * 4));
    params.forEach((x, i) => p.setUint32(i * 4, x >>> 0, true));
    await this.device.transferOut(this.epOut, this._container(TYPE.Command, op, tid, new Uint8Array(p.buffer)));
    if (dataOut) await this.device.transferOut(this.epOut, this._container(TYPE.Data, op, tid, dataOut));

    let data = null;
    for (let guard = 0; guard < 10; guard++) {
      const c = await this._readContainer();
      if (c.type === TYPE.Data) { data = c.payload; continue; }
      if (c.type === TYPE.Response) {
        if (c.code !== 0x2001 && !allowError) throw new PTPError(c.code, op);
        return { code: c.code, data };
      }
    }
    throw new Error('Unerwartete Antwortsequenz der Kamera');
  }

  async getDeviceInfo() {
    const { data } = await this.transaction(OP.GetDeviceInfo);
    const r = new Reader(data);
    r.u16(); r.u32(); r.u16(); r.str(); r.u16();
    const ops = r.arr16(), events = r.arr16(), props = r.arr16();
    r.arr16(); r.arr16();
    return { manufacturer: r.str(), model: r.str(), version: r.str(), serial: r.str(), ops, events, props };
  }

  async getProp(code) {
    const { data } = await this.transaction(OP.GetDevicePropValue, [code]);
    return data || new Uint8Array(0);
  }
  async setProp(code, bytes) {
    return this.transaction(OP.SetDevicePropValue, [code], bytes);
  }
}

export class Reader {
  constructor(bytes) { this.b = bytes; this.v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); this.o = 0; }
  u8() { return this.v.getUint8(this.o++); }
  u16() { const x = this.v.getUint16(this.o, true); this.o += 2; return x; }
  u32() { const x = this.v.getUint32(this.o, true); this.o += 4; return x; }
  arr16() { const n = this.u32(); const a = []; for (let i = 0; i < n; i++) a.push(this.u16()); return a; }
  str() {
    if (this.o >= this.b.byteLength) return '';
    const n = this.u8(); let s = '';
    for (let i = 0; i < n; i++) { const c = this.u16(); if (c) s += String.fromCharCode(c); }
    return s;
  }
}

export function packString(s) {
  if (!s) return new Uint8Array([0]);
  const n = s.length + 1;
  const b = new Uint8Array(1 + n * 2);
  const v = new DataView(b.buffer);
  b[0] = n;
  for (let i = 0; i < s.length; i++) v.setUint16(1 + i * 2, s.charCodeAt(i), true);
  return b;
}
export function packInt(value, size = 2) {
  const b = new Uint8Array(size), v = new DataView(b.buffer);
  if (size === 1) v.setUint8(0, value & 0xFF);
  else if (size === 2) v.setUint16(0, value & 0xFFFF, true);
  else v.setUint32(0, value >>> 0, true);
  return b;
}
export function unpackInt(bytes, signed) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength >= 4) return signed ? v.getInt32(0, true) : v.getUint32(0, true);
  if (bytes.byteLength >= 2) return signed ? v.getInt16(0, true) : v.getUint16(0, true);
  return bytes.byteLength ? v.getUint8(0) : 0;
}

// ───────────────────────── Native Brücke (empfohlen auf dem Mac) ─────────────────────────
// Der lokale Server „fujibridge“ reicht PTP-Befehle über Apples ImageCaptureCore an die
// Kamera weiter. Dafür muss der macOS-Kameradienst nicht beendet werden.
const b64 = bytes => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); };
const unb64 = str => Uint8Array.from(atob(str || ''), c => c.charCodeAt(0));

async function api(path, body) {
  const res = await fetch(path, { method: body === undefined ? 'GET' : 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
  if (!res.ok) throw new Error(t('Brücke antwortet mit HTTP {status}', { status: res.status }));
  return res.json();
}

export class BridgeDevice {
  constructor(log = () => {}) { this.log = log; this.kind = 'bridge'; }

  /** Läuft die native Brücke? */
  static async available() {
    try { return (await api('/api/status')).bridge === true; } catch { return false; }
  }
  static status() { return api('/api/status'); }

  async connect() {
    const st = await api('/api/connect', {});
    if (!st.ok) {
      throw new Error(st.found
        ? t('Kamera gefunden, aber keine Sitzung: {err}. Kamera aus- und wieder einschalten.', { err: st.error || t('unbekannter Fehler') })
        : t('Keine Fujifilm-Kamera gefunden. Ist sie eingeschaltet und mit einem USB-C-Datenkabel verbunden?'));
    }
    this.usbProductId = st.usbProductId;
    this.info = await this.getDeviceInfo();
    return this.info;
  }
  async disconnect() { try { await api('/api/disconnect', {}); } catch {} }

  async transaction(op, params = [], dataOut = null, allowError = false) {
    const r = await api('/api/ptp', { op, params, data: dataOut ? b64(dataOut) : undefined });
    if (r.error && !r.code) throw new Error(r.error);
    if (r.code !== 0x2001 && !allowError) throw new PTPError(r.code, op);
    return { code: r.code, data: unb64(r.data) };
  }

  async getDeviceInfo() {
    const { data } = await this.transaction(0x1001);
    const r = new Reader(data);
    r.u16(); r.u32(); r.u16(); r.str(); r.u16();
    const ops = r.arr16(), events = r.arr16(), props = r.arr16();
    r.arr16(); r.arr16();
    return { manufacturer: r.str(), model: r.str(), version: r.str(), serial: r.str(), ops, events, props };
  }
  async getProp(code) { return (await this.transaction(0x1015, [code])).data; }
  async setProp(code, bytes) { return this.transaction(0x1016, [code], bytes); }
}
