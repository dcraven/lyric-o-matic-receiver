// Tests for js/view.js. Run in Node (`node receiver/test/run-node.mjs`) or open test/index.html in a browser.
import { screenFor, contentKey, timedLines, countdownDots, formatCountdown, fitRows, plainOffset } from '../js/view.js';
import { lineIndexAt } from '../js/timing.js';

export const tests = [];
const test = (name, fn) => tests.push({ name, fn });

function eq(actual, expected, msg = '') {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg} expected ${e} but got ${a}`);
}

const song = (lyrics, extra = {}) => ({ mode: 'lyrics', song: { title: 'T', artist: 'A', duration: 200 }, lyrics, ...extra });

test('each kind of state gets its screen', () => {
  eq(screenFor(null), 'idle', 'before any message');
  eq(screenFor({ mode: 'idle' }), 'idle');
  eq(screenFor(song({ type: 'synced', lines: [{ t: 0, text: 'a' }] })), 'synced');
  eq(screenFor(song({ type: 'plain', text: 'words' })), 'plain');
  eq(screenFor(song({ type: 'none' })), 'card');
  eq(screenFor(song(undefined)), 'card', 'still looking up');
});

test('a refresh keeps the same content; a new song or lyrics arriving do not', () => {
  const found = song({ type: 'plain', text: 'words' }, { positionMs: 1 });
  eq(contentKey(found), contentKey({ ...found, positionMs: 5000 }));
  if (contentKey(found) === contentKey(song(undefined))) throw new Error('lyrics arriving must rebuild');
  if (contentKey({ mode: 'idle' }) === contentKey({ mode: 'idle', noSpeakers: true })) throw new Error('idle message changes');
});

test('lines as the phone sends them can be timed', () => {
  const lines = timedLines({ type: 'synced', lines: [{ t: 1000, text: 'a' }, { t: 5000, text: 'b' }] });
  eq(lineIndexAt(lines, 6000), 1);
});

test('gap dots count down to one', () => {
  eq(countdownDots(17_200), '●●●●● 18');
  eq(countdownDots(5_000), '●●●●●');
  eq(countdownDots(1_400), '●●');
  eq(countdownDots(200), '●');
});

test('countdown is minutes and seconds', () => {
  eq(formatCountdown(1800), '30:00');
  eq(formatCountdown(64.2), '1:05');
  eq(formatCountdown(-3), '0:00');
  eq(formatCountdown(3720), '1:02:00');
});

// 10 px per character at the full size of 80.
const measure = (text) => text.length * 10;

test('a line that fits, or nearly does, stays on one row', () => {
  eq(fitRows('abcde fghij', measure, 200, 80), { rows: ['abcde fghij'], size: 80 });
  eq(fitRows('abcde fghij', measure, 88, 80), { rows: ['abcde fghij'], size: 64 });
});

test('a longer line splits into two even rows (spec: very long line)', () => {
  eq(fitRows('aaaa bbbb cccc dddd', measure, 100, 80), { rows: ['aaaa bbbb', 'cccc dddd'], size: 60 });
});

test('rows that still do not fit shrink further rather than clip', () => {
  eq(fitRows('aaaaaaaaaa bbbbbbbbbb', measure, 50, 80), { rows: ['aaaaaaaaaa', 'bbbbbbbbbb'], size: 40 });
  eq(fitRows('aaaaaaaaaa', measure, 50, 80), { rows: ['aaaaaaaaaa'], size: 40 });
});

test('plain lyrics scroll over the song', () => {
  eq(plainOffset(0, 200, 3000, 1000), 0);
  eq(plainOffset(100_000, 200, 3000, 1000), 1000);
  eq(plainOffset(200_000, 200, 3000, 1000), 2000);
  eq(plainOffset(100_000, 200, 500, 1000), 0, 'fits already');
});
