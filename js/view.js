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
 * Size of the current line (spec: "Fit long lines without clipping"). naturalWidth is its width on one
 * row at full size. Shrinks by up to 25%; beyond that it stays at the smallest size and wraps.
 */
export function fitLine(naturalWidth, availableWidth, fullSize, minSize = fullSize * 0.75) {
  if (naturalWidth <= availableWidth) return { size: fullSize, wrap: false };
  const size = fullSize * (availableWidth / naturalWidth);
  return size >= minSize ? { size, wrap: false } : { size: minSize, wrap: true };
}

/** Pixels to scroll plain lyrics up: still for the first and last tenth of the song, steady in between. */
export function plainOffset(positionMs, durationSec, contentHeight, viewHeight) {
  const overflow = Math.max(0, contentHeight - viewHeight);
  const durationMs = (durationSec || 240) * 1000;
  const progress = (positionMs / durationMs - 0.1) / 0.8;
  return overflow * Math.min(1, Math.max(0, progress));
}
