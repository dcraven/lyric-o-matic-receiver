// Draws the screens (idle, karaoke, plain lyrics, title card) from the phone's messages.
import { LyricsClock, displayStateAt } from './timing.js';
import { screenFor, contentKey, timedLines, countdownDots, formatCountdown, fitLine, plainOffset } from './view.js';

const SLIDE_MS = 400;
const BEFORE = 1, AFTER = 2; // context lines around the current one (design D7)

export function createDisplay(doc = document, now = () => performance.now()) {
  const $ = (id) => doc.getElementById(id);
  const screens = { idle: $('idle'), synced: $('synced'), plain: $('plain'), card: $('card') };
  const clock = new LyricsClock(now);
  let settings = { nudgeMs: 0, leadMs: 400 };
  let state = null, key = null, screen = 'idle';
  let idleEndsAt = null;
  let lines = [], sung = [], nodes = new Map(), focus = null, shownAs = '';

  function showScreen(name) {
    screen = name;
    for (const [n, el] of Object.entries(screens)) el.classList.toggle('shown', n === name);
    $('song-corner').hidden = name === 'idle' || name === 'card';
  }

  function setArt(url) {
    const img = $('card-art');
    if (img.dataset.url === (url ?? '')) return;
    img.dataset.url = url ?? '';
    img.hidden = true;
    img.onload = () => { img.hidden = false; };
    if (url) img.src = url; else img.removeAttribute('src');
  }

  function rebuild() {
    showScreen(screenFor(state));
    nodes = new Map();
    focus = null;
    shownAs = '';
    $('lines').replaceChildren();
    $('countdown').hidden = true;
    if (screen === 'idle') {
      $('idle-message').textContent = state?.noSpeakers ? 'Pick a speaker in the app' : 'Ready. Start some music to sing along.';
      return;
    }
    const { title, artist } = state.song;
    $('song-corner').textContent = [title, artist].filter(Boolean).join(' · ');
    $('card-title').textContent = title;
    $('card-artist').textContent = artist ?? '';
    // Synced lines without text mark instrumental breaks; they take no row of their own.
    lines = screen === 'synced' ? timedLines(state.lyrics) : [];
    sung = lines.map((line, index) => ({ ...line, index })).filter((l) => l.text.trim() !== '');
    if (screen === 'plain') $('plain-text').textContent = state.lyrics.text;
  }

  function lineNode(i) {
    let node = nodes.get(i);
    if (!node) {
      node = doc.createElement('div');
      const text = doc.createElement('span');
      text.className = 'text';
      text.textContent = sung[i].text;
      const bar = doc.createElement('div');
      bar.className = 'bar';
      bar.append(doc.createElement('div'));
      node.append(text, bar);
      nodes.set(i, node);
    }
    return node;
  }

  function sizeCurrent(node) {
    const box = $('lines');
    const text = node.firstChild;
    node.style.fontSize = '';
    const full = parseFloat(getComputedStyle(node).fontSize);
    text.style.whiteSpace = 'nowrap';
    text.style.maxWidth = 'none'; // or the width measured is capped at the box
    const fit = fitLine(text.offsetWidth, box.clientWidth, full);
    text.style.maxWidth = '';
    text.style.whiteSpace = fit.wrap ? '' : 'nowrap';
    node.style.fontSize = `${fit.size}px`;
    // Two rows at most: a line too long even for that shrinks further rather than taking a third.
    let size = fit.size;
    const rows = () => Math.round(text.offsetHeight / parseFloat(getComputedStyle(node).lineHeight));
    while (fit.wrap && rows() > 2 && size > full * 0.4) node.style.fontSize = `${(size *= 0.96)}px`;
  }

  // Animations use `transform`, which older TV browsers support (unlike `translate` and `scale`).
  function animate(node, from) {
    node.animate(
      [from, { transform: 'none', opacity: getComputedStyle(node).opacity }],
      { duration: SLIDE_MS, easing: 'ease-in-out' },
    );
  }

  /** Lays out the lines around sung[at]; `slide` animates them from where they were. */
  function layout(at, slide) {
    const box = $('lines');
    const before = new Map([...nodes]
      .filter(([, n]) => n.isConnected)
      .map(([i, n]) => [i, { rect: n.getBoundingClientRect(), opacity: getComputedStyle(n).opacity }]));
    const wanted = [];
    for (let i = Math.max(0, at - BEFORE); i <= Math.min(sung.length - 1, at + AFTER); i++) wanted.push(i);
    for (const [i, node] of nodes) if (!wanted.includes(i)) { node.remove(); nodes.delete(i); }
    for (const i of wanted) {
      const node = lineNode(i);
      node.className = `line ${i === at ? 'current' : i < at ? 'previous' : 'upcoming'}`;
      node.style.fontSize = '';
      node.style.visibility = '';
      if (!node.isConnected) box.append(node);
      if (i === at) sizeCurrent(node);
    }
    const gap = box.clientHeight * 0.025;
    const current = nodes.get(at);
    const previous = nodes.get(at - 1);
    // The current line sits just above the middle, lower if the line before it needs the room.
    let top = Math.max(box.clientHeight * 0.42 - current.offsetHeight / 2, previous ? previous.offsetHeight + gap : 0);
    if (previous) previous.style.top = `${top - gap - previous.offsetHeight}px`;
    for (let i = at; i <= wanted.at(-1); i++) {
      const node = nodes.get(i);
      node.style.top = `${top}px`;
      if (top + node.offsetHeight > box.clientHeight && i !== at) node.style.visibility = 'hidden';
      top += node.offsetHeight + gap;
    }
    if (!slide) return;
    for (const i of wanted) {
      const node = nodes.get(i), from = before.get(i), to = node.getBoundingClientRect();
      if (!from || !from.rect.height) {
        animate(node, { opacity: 0, transform: 'translateY(4vh)' });
        continue;
      }
      const dy = from.rect.top + from.rect.height / 2 - to.top - to.height / 2;
      const scale = Math.min(from.rect.height / to.height, 1.8);
      animate(node, { opacity: from.opacity, transform: `translateY(${dy}px) scale(${scale})` });
    }
  }

  function drawSynced() {
    const view = displayStateAt(lines, clock.positionMs(), settings);
    const sungAt = (index) => sung.findIndex((l) => l.index === index);
    let at, mode;
    if (view.mode === 'gap') {
      at = sungAt(view.nextIndex);
      mode = 'gap';
    } else if (view.mode === 'end') {
      at = sung.length - 1;
      mode = 'end';
    } else {
      at = view.index < 0 ? 0 : sungAt(view.index);
      mode = view.index < 0 ? 'waiting' : 'singing';
    }
    if (at !== focus || mode !== shownAs) {
      $('lines').dataset.mode = mode;
      const slide = focus !== null && at !== focus;
      const gapOver = shownAs === 'gap' && !slide;
      layout(at, slide);
      // The line lights up where it is; the lines around it come back gently.
      if (gapOver) for (const [i, node] of nodes) if (i !== at) animate(node, { opacity: 0 });
      focus = at;
      shownAs = mode;
    }
    const countdown = $('countdown');
    countdown.hidden = mode !== 'gap';
    if (mode === 'gap') {
      countdown.textContent = countdownDots(view.msUntilNext);
      countdown.style.top = `${nodes.get(at).offsetTop}px`;
    }
    const fill = nodes.get(at)?.querySelector('.bar div');
    if (fill) fill.style.width = `${(view.progress ?? 0) * 100}%`;
  }

  return {
    state(msg) {
      state = msg;
      if (msg.mode === 'lyrics') {
        clock.update(msg);
        idleEndsAt = null; // the countdown restarts from the next heartbeat after music stops
        setArt(msg.song?.artUrl);
      }
      const next = contentKey(msg);
      if (next !== key) { key = next; rebuild(); }
    },
    settings(msg) {
      for (const name of ['nudgeMs', 'leadMs']) if (Number.isFinite(msg[name])) settings[name] = msg[name];
    },
    heartbeat(msg) {
      idleEndsAt = Number.isFinite(msg.idleRemainingSec) ? now() + msg.idleRemainingSec * 1000 : null;
    },
    /** Call on every animation frame. */
    frame() {
      if (screen === 'idle') {
        const el = $('idle-countdown');
        const text = idleEndsAt === null ? '' : `Turns off in ${formatCountdown((idleEndsAt - now()) / 1000)}`;
        if (el.textContent !== text) el.textContent = text;
      } else if (screen === 'synced') {
        drawSynced();
      } else if (screen === 'plain') {
        const view = $('plain-view'), text = $('plain-text');
        const y = plainOffset(clock.positionMs(), state.song.duration, text.offsetHeight, view.clientHeight);
        text.style.transform = `translateY(${-y}px)`; // not `translate`: the TV runs Chrome 92
      }
    },
  };
}
