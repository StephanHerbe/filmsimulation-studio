// Eigene Beispielfotos pro Genre – dauerhaft im Browser (IndexedDB) gespeichert.
// Ohne eigenes Foto werden die mitgelieferten Standardfotos verwendet.
const DB = 'fsg-photos', STORE = 'photos';
const key = (genre, i) => `${genre}:${i}`;

let dbPromise = null;
function db() {
  dbPromise ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbPromise;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => res(req?.result);
    t.onerror = () => rej(t.error);
  });
}

/** Wandelt ImageData in ein JPEG um (lange Kante max. 2000 px), damit der Speicher klein bleibt. */
export function imageDataToBlob(img) {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  c.getContext('2d').putImageData(img, 0, 0);
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.9));
}

export const Photos = {
  get: (genre, i) => tx('readonly', s => s.get(key(genre, i))),
  set: (genre, i, blob) => tx('readwrite', s => s.put(blob, key(genre, i))),
  remove: (genre, i) => tx('readwrite', s => s.delete(key(genre, i))),
  /** Alle gespeicherten Fotos als Map "genre:i" → Blob */
  async all() {
    const d = await db();
    return new Promise((res, rej) => {
      const out = new Map();
      const cur = d.transaction(STORE).objectStore(STORE).openCursor();
      cur.onsuccess = () => { const c = cur.result; if (c) { out.set(c.key, c.value); c.continue(); } else res(out); };
      cur.onerror = () => rej(cur.error);
    });
  },
};
