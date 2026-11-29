// The accent colour for a song, taken from its artwork (design D8). pickAccent works on raw pixels, so
// it runs in tests; accentFromArt does the loading.

export const DEFAULT_ACCENT = '#ffcc33';
const BACKGROUND = [11, 11, 16];
const MIN_CONTRAST = 4.5;
const MIN_SHARE = 0.03;   // a colour has to cover this much of the picture to count
const BUCKETS = 24;       // of hue

function luminance([r, g, b]) {
  const [lr, lg, lb] = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function hue(r, g, b, max, delta) {
  const h = max === r ? (g - b) / delta : max === g ? 2 + (b - r) / delta : 4 + (r - g) / delta;
  return (h * 60 + 360) % 360;
}

/**
 * The most prominent vivid colour in RGBA pixel data, as "#rrggbb". Returns the default when the picture
 * is essentially grey, or the colour would be hard to read on the background.
 */
export function pickAccent(data) {
  const buckets = Array.from({ length: BUCKETS }, () => ({ weight: 0, count: 0, sum: [0, 0, 0] }));
  const pixels = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const max = Math.max(r, g, b), delta = max - Math.min(r, g, b);
    if (max < 80 || delta / max < 0.35) continue; // too dark or too grey to be an accent
    const bucket = buckets[Math.floor((hue(r, g, b, max, delta) / 360) * BUCKETS) % BUCKETS];
    const weight = (delta / max) * (max / 255);
    bucket.weight += weight;
    bucket.count++;
    [r, g, b].forEach((v, c) => { bucket.sum[c] += v * weight; });
  }
  const candidates = buckets.filter((b) => b.count >= pixels * MIN_SHARE).sort((a, b) => b.weight - a.weight);
  for (const { sum, weight } of candidates) {
    const rgb = sum.map((v) => Math.round(v / weight));
    if (contrast(rgb, BACKGROUND) >= MIN_CONTRAST) return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  }
  return DEFAULT_ACCENT;
}

/** Resolves to the accent for the picture at url; the default if it can't be loaded or read. */
export function accentFromArt(url, doc = document) {
  return new Promise((resolve) => {
    if (!url) return resolve(DEFAULT_ACCENT);
    const img = new Image();
    img.crossOrigin = 'anonymous'; // reading the pixels needs the image server's permission
    img.onerror = () => resolve(DEFAULT_ACCENT);
    img.onload = () => {
      try {
        const canvas = doc.createElement('canvas');
        canvas.width = canvas.height = 48;
        const context = canvas.getContext('2d');
        context.drawImage(img, 0, 0, 48, 48);
        resolve(pickAccent(context.getImageData(0, 0, 48, 48).data));
      } catch {
        resolve(DEFAULT_ACCENT);
      }
    };
    img.src = url;
  });
}
