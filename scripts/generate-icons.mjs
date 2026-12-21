// Erzeugt die PWA-Icons (Dartscheibe) ohne externe Abhängigkeiten: node scripts/generate-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const OUT = new URL('../public/icons/', import.meta.url);
const BG = [18, 21, 26]; // --bg aus styles.css
const RED = [192, 67, 77];
const GREEN = [47, 184, 114];
const CREAM = [238, 241, 245];
const BLACK = [39, 46, 56];

// Ringe als Anteil des Scheibenradius: [äußerer Radius, Farbe]
const RINGS = [
  [1.0, BLACK],
  [0.94, RED],
  [0.86, BLACK],
  [0.62, GREEN],
  [0.54, CREAM],
  [0.32, RED],
  [0.18, GREEN],
  [0.08, RED],
];

/** Farbe an Position (dx, dy) relativ zur Mitte, in Einheiten des Scheibenradius. */
function colorAt(dist) {
  let color = null;
  for (const [outer, c] of RINGS) {
    if (dist <= outer) color = c;
  }
  return color;
}

/** `scale` = Anteil der Kantenlänge, den die Scheibe einnimmt (Maskable braucht Rand). */
function render(size, scale, opaqueCorners) {
  const radius = (size * scale) / 2;
  const center = size / 2;
  const SS = 3; // Supersampling für glatte Kanten
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const dx = x + (sx + 0.5) / SS - center;
          const dy = y + (sy + 0.5) / SS - center;
          const c = colorAt(Math.hypot(dx, dy) / radius) ?? (opaqueCorners ? BG : null);
          if (c !== null) {
            r += c[0]; g += c[1]; b += c[2]; a += 255;
          }
        }
      }
      const n = SS * SS;
      const i = y * (size * 4 + 1) + 1 + x * 4;
      raw[i] = a === 0 ? 0 : Math.round(r / (a / 255));
      raw[i + 1] = a === 0 ? 0 : Math.round(g / (a / 255));
      raw[i + 2] = a === 0 ? 0 : Math.round(b / (a / 255));
      raw[i + 3] = Math.round(a / n);
    }
  }
  return encodePng(size, raw);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}
function encodePng(size, raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // Bit-Tiefe
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(OUT, { recursive: true });
const files = [
  // Normale Icons: Scheibe füllt fast alles, Ecken transparent -> hier deckend dunkel, damit iOS keinen weißen Rand zeigt.
  ['icon-192.png', 192, 0.92, true],
  ['icon-512.png', 512, 0.92, true],
  ['apple-touch-icon.png', 180, 0.92, true],
  // Maskable: Sicherheitszone (innere 80 %), Hintergrund vollflächig.
  ['icon-maskable-512.png', 512, 0.7, true],
];
for (const [name, size, scale, opaque] of files) {
  writeFileSync(new URL(name, OUT), render(size, scale, opaque));
  console.log(`geschrieben: public/icons/${name}`);
}
