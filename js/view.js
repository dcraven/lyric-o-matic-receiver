// What to put on screen, worked out from the phone's messages. No DOM, so it runs in tests.

/** Which screen a `state` message calls for: 'idle', 'synced', 'plain' or 'card' (title card). */
export function screenFor(state) {
  if (!state || state.mode !== 'lyrics' || !state.song) return 'idle';
  const lyrics = state.lyrics;
  if (lyrics?.type === 'synced' && lyrics.lines?.some((l) => l.text.trim() !== '')) return 'synced';
  if (lyrics?.type === 'plain' && lyrics.text?.trim()) return 'plain';
  return 'card'; // no lyrics, or still looking them up
}

/** Changes when the screen has to be rebuilt, not on a refresh of the same thing. */
export function contentKey(state) {
  const screen = screenFor(state);
  if (screen === 'idle') return `idle ${!!state?.noSpeakers}`;
  const { title, artist, duration } = state.song;
  return JSON.stringify([screen, title, artist, Math.round(duration ?? 0)]);
}

/** The phone sends synced lines as {t, text} (design D5); timing.js reads {timeMs, text}. */
export function timedLines(lyrics) {
  return (lyrics?.lines ?? []).map(({ t, text }) => ({ timeMs: t, text }));
}

/** The gap countdown: one dot for each of the last five seconds, with the number while it's further off. */
export function countdownDots(msUntilNext) {
  const seconds = Math.max(1, Math.ceil(msUntilNext / 1000));
  return seconds > 5 ? `●●●●● ${seconds}` : '●'.repeat(seconds);
}

/** "29:05", or "1:02:00" past an hour. */
export function formatCountdown(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const two = (n) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/**
 * The rows and font size a line has as the current line (spec: "Fit long lines without clipping").
 * measure(text) is the width on one row at full size. A line shrinks by up to 25% to stay on one row;
 * beyond that it splits into the two most even rows, shrinking further only if those still don't fit.
 * The line keeps these rows in every position, so it never re-flows while it moves.
 */
export function fitRows(text, measure, availableWidth, fullSize, minSize = fullSize * 0.75) {
  const fitting = (rows) => fullSize * Math.min(1, availableWidth / Math.max(...rows.map(measure)));
  const one = fitting([text]);
  if (one >= minSize) return { rows: [text], size: one };
  const words = text.trim().split(/\s+/);
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const rows = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    const width = Math.max(...rows.map(measure));
    if (!best || width < best.width) best = { rows, width };
  }
  if (!best) return { rows: [text], size: one }; // one enormous word
  return { rows: best.rows, size: Math.min(minSize, fitting(best.rows)) };
}

/** Pixels to scroll plain lyrics up: still for the first and last tenth of the song, steady in between. */
export function plainOffset(positionMs, durationSec, contentHeight, viewHeight) {
  const overflow = Math.max(0, contentHeight - viewHeight);
  const durationMs = (durationSec || 240) * 1000;
  const progress = (positionMs / durationMs - 0.1) / 0.8;
  return overflow * Math.min(1, Math.max(0, progress));
}
