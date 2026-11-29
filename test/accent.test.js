import { pickAccent, contrast, DEFAULT_ACCENT } from '../js/accent.js';

const assert = (ok, message) => { if (!ok) throw new Error(message); };
const equal = (actual, expected) => assert(actual === expected, `expected ${expected}, got ${actual}`);
/** RGBA data for 100 pixels split between colours: [[r, g, b, count], …]. */
const picture = (...parts) => new Uint8ClampedArray(parts.flatMap(([r, g, b, n]) => Array(n).fill([r, g, b, 255]).flat()));

export const tests = [
  { name: 'accent: the vivid colour wins over a grey majority', fn: () => equal(pickAccent(picture([40, 40, 40, 70], [240, 120, 20, 30])), '#f07814') },
  { name: 'accent: grey artwork gets the default', fn: () => equal(pickAccent(picture([200, 200, 200, 50], [20, 20, 20, 50])), DEFAULT_ACCENT) },
  { name: 'accent: a colour unreadable on the background is passed over', fn: () => equal(pickAccent(picture([20, 20, 200, 100])), DEFAULT_ACCENT) },
  { name: 'accent: the next readable colour is used', fn: () => equal(pickAccent(picture([20, 20, 200, 70], [40, 220, 90, 30])), '#28dc5a') },
  { name: 'accent: a speck of colour is ignored', fn: () => equal(pickAccent(picture([30, 30, 30, 99], [255, 0, 255, 1])), DEFAULT_ACCENT) },
  { name: 'accent: white on black has the highest contrast', fn: () => assert(Math.round(contrast([255, 255, 255], [0, 0, 0])) === 21, 'not 21') },
];
