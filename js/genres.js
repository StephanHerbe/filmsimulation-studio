// Fotografie-Genres: Beispielfotos, Kamera-Grundeinstellungen und Startpunkte.
const u = id => `https://images.unsplash.com/photo-${id}?w=1800&q=82&auto=format&fit=crop`;

export const GENRES = [
  {
    id: 'landscape', name: 'Landschaft', icon: '⛰',
    desc: 'Weite, Himmel, Natur – Dynamik und satte Farben.',
    images: [u('1506905925346-21bda4d32df4'), u('1501785888041-af3ef285b470'), u('1470071459604-3b5ec3a7fe05')],
    camera: { wbMode: 'daylight', dr: 400, nr: -4, sharpness: 1, chromeBoost: 10, blueBoost: 25, simBias: { velvia: 6, provia: 4, classicchrome: 3 } },
  },
  {
    id: 'portrait', name: 'Portrait', icon: '◐',
    desc: 'Hauttöne, weiche Übergänge, schmeichelndes Licht.',
    images: [u('1494790108377-be9c29b29330'), u('1507003211169-0a1dd7228f2d'), u('1438761681033-6461ffad8d80')],
    camera: { wbMode: 'auto', dr: 200, nr: -2, sharpness: -1, chromeBoost: 0, blueBoost: 0, simBias: { astia: 8, pronegstd: 6, proneghi: 5, nostalgicneg: 4 } },
  },
  {
    id: 'street', name: 'Street', icon: '◉',
    desc: 'Alltag, Kontraste, Reportage-Charakter.',
    images: [u('1477959858617-67f85cf4f1df'), u('1449824913935-59a10b8d2000'), u('1517732306149-e8f829eb588a')],
    camera: { wbMode: 'auto', dr: 400, nr: -4, sharpness: 0, chromeBoost: 10, blueBoost: 0, simBias: { classicchrome: 8, classicneg: 7, eternabb: 2 } },
  },
  {
    id: 'architecture', name: 'Architektur', icon: '⌂',
    desc: 'Linien, Flächen, klare Strukturen.',
    images: [u('1486406146926-c627a92ad1ab'), u('1487958449943-2429e8be8625'), u('1511818966892-d7d671e672a2')],
    camera: { wbMode: 'daylight', dr: 200, nr: -4, sharpness: 1, chromeBoost: 0, blueBoost: 20, simBias: { classicchrome: 5, provia: 4, proneghi: 3 } },
  },
  {
    id: 'night', name: 'Nacht & Stadt', icon: '☾',
    desc: 'Kunstlicht, Neon, Atmosphäre nach Sonnenuntergang.',
    images: [u('1514565131-fce0801e5785'), u('1519501025264-65ba15a82390'), u('1480714378408-67cf0d13bc1b')],
    camera: { wbMode: 'auto', dr: 200, nr: -2, sharpness: 0, chromeBoost: 10, blueBoost: 10, simBias: { eterna: 5, classicneg: 4, nostalgicneg: 3 } },
  },
  {
    id: 'nature', name: 'Natur & Wald', icon: '❦',
    desc: 'Grüntöne, Licht im Blätterdach, Details.',
    images: [u('1441974231531-c6227db76b6e'), u('1469474968028-56623f02e42e'), u('1500530855697-b586d89ba3ee')],
    camera: { wbMode: 'auto', dr: 400, nr: -4, sharpness: 1, chromeBoost: 15, blueBoost: 10, simBias: { provia: 5, velvia: 4, classicneg: 3 } },
  },
  {
    id: 'food', name: 'Food', icon: '◍',
    desc: 'Appetitliche Farben, Texturen, Wärme.',
    images: [u('1504674900247-0877df9cc836'), u('1540189549336-e6e99c3679fe'), u('1565299624946-b28f40a0ae38')],
    camera: { wbMode: 'auto', dr: 200, nr: -2, sharpness: 0, chromeBoost: 0, blueBoost: 0, simBias: { provia: 5, astia: 5, nostalgicneg: 4 } },
  },
  {
    id: 'travel', name: 'Reise & Alltag', icon: '✈',
    desc: 'Vielseitig – ein Look für alle Situationen.',
    images: [u('1507525428034-b723cf961d3e'), u('1502602898657-3e91760cbb34'), u('1473093295043-cdd812d0e601')],
    camera: { wbMode: 'auto', dr: 400, nr: -4, sharpness: 0, chromeBoost: 10, blueBoost: 10, simBias: { classicneg: 5, classicchrome: 5, nostalgicneg: 4 } },
  },
];
export const genreById = id => GENRES.find(g => g.id === id);

// Startpunkte (setzen die Look-Regler; danach frei anpassbar)
export const STARTERS = [
  { id: 'natural', name: 'Natürlich', look: {} },
  { id: 'vivid', name: 'Lebendig', look: { saturation: 45, contrast: 25, chrome: 50, highlights: 10 } },
  { id: 'analog-warm', name: 'Analog warm', look: { saturation: -10, warmth: 35, contrast: 0, fade: 10, grain: 45, chrome: 30, tint: 5 } },
  { id: 'reportage', name: 'Reportage kühl', look: { saturation: -30, warmth: -12, contrast: 25, shadows: 15, grain: 40, chrome: 40, tint: -6 } },
  { id: 'cinematic', name: 'Cinematic', look: { saturation: -35, contrast: -25, warmth: -5, fade: 35, grain: 30, softness: 10 } },
  { id: 'negative', name: 'Negativfilm', look: { saturation: -15, contrast: 25, tint: -15, warmth: -5, grain: 40, chrome: 45 } },
  { id: 'soft', name: 'Pastell & weich', look: { saturation: -10, contrast: -30, highlights: -20, shadows: -30, fade: 20, softness: 30 } },
  { id: 'bw', name: 'Schwarzweiß', look: { mono: true, monoFilter: 'ye', contrast: 20, grain: 50, shadows: 10 } },
  { id: 'bw-hard', name: 'S/W dramatisch', look: { mono: true, monoFilter: 'r', contrast: 50, shadows: 40, highlights: 20, grain: 70 } },
];
