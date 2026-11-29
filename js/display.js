// Draws the screens (idle, karaoke, plain lyrics, title card) from the phone's messages.
import { LyricsClock, displayStateAt } from './timing.js';
import { screenFor, contentKey, timedLines, countdownDots, formatCountdown, fitRows, plainOffset } from './view.js';
import { accentFromArt, DEFAULT_ACCENT } from './accent.js';

const SLIDE_MS = 400;
const THEME_FADE_MS = 1100; // a little over --theme-fade
const BEFORE = 1, AFTER = 2; // context lines around the current one (design D7)

export function createDisplay(doc = document, now = () => performance.now()) {
  const $ = (id) => doc.getElementById(id);
  const screens = { idle: $('idle'), synced: $('synced'), plain: $('plain'), card: $('card') };
  const clock = new LyricsClock(now);
  let settings = { nudgeMs: 0, leadMs: 400 };
  let state = null, key = null, screen = 'idle';
  let idleEndsAt = null;
  let themingTimer;
  let lines = [], sung = [], nodes = new Map(), focus = null, shownAs = '';

  function showScreen(name) {
    screen = name;
    $('art').classList.toggle('shown', name !== 'idle');
    for (const [n, el] of Object.entries(screens)) el.classList.toggle('shown', n === name);
    $('song-corner').hidden = name === 'idle' || name === 'card';
  }

  /** The artwork on the card and behind the lyrics, and the accent colour taken from it. */
  function setArt(url) {
    const img = $('card-art');
    if (img.dataset.url === (url ?? '')) return;
    $('art-picture').style.backgroundImage = url ? `url(${JSON.stringify(url)})` : 'none';
    const setAccent = (colour) => doc.documentElement.style.setProperty('--accent', colour);
    setAccent(DEFAULT_ACCENT);
    accentFromArt(url, doc).then((colour) => {
      if (img.dataset.url === (url ?? '')) setAccent(colour); // unless the song has changed meanwhile
    });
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

  /** Font sizes from the CSS variables, in pixels, and a way to measure a row of the current line. */
  function measuring() {
    const probe = doc.createElement('div');
    probe.className = 'probe';
    $('lines').append(probe);
    const px = (name) => {
      probe.style.fontSize = `var(${name})`;
      return parseFloat(getComputedStyle(probe).fontSize);
    };
    const context = px('--context-size');
    const full = px('--current-size');
    const width = (text) => {
      probe.textContent = text;
      return probe.offsetWidth;
    };
    return { full, context, width, done: () => probe.remove() };
  }

  /** A line's element. Its rows are decided here, once, so they never change while it moves. */
  function lineNode(i, sizes) {
    let node = nodes.get(i);
    if (!node) {
      node = doc.createElement('div');
      const fit = fitRows(sung[i].text, sizes.width, $('lines').clientWidth, sizes.full);
      for (const text of fit.rows) {
        const row = doc.createElement('div');
        row.className = 'row';
        row.textContent = text;
        node.append(row);
      }
      const bar = doc.createElement('div');
      bar.className = 'bar';
      bar.append(doc.createElement('div'));
      node.append(bar);
      node.style.fontSize = `${fit.size}px`;
      // Other lines are the same element scaled down to the context size.
      node.dataset.contextScale = String(Math.min(1, sizes.context / fit.size));
      nodes.set(i, node);
    }
    return node;
  }

  // Animations use `transform`, which older TV browsers support (unlike `translate` and `scale`).
  function animate(node, from) {
    node.animate(
      [from, { transform: node.style.transform, opacity: getComputedStyle(node).opacity, textShadow: getComputedStyle(node).textShadow }],
      { duration: SLIDE_MS, easing: 'ease-in-out' },
    );
  }

  /** Lays out the lines around sung[at], animating them from how they looked before. */
  function layout(at, mode) {
    const box = $('lines');
    const before = new Map([...nodes]
      .filter(([, n]) => n.isConnected)
      .map(([i, n]) => {
        const style = getComputedStyle(n);
        return [i, { rect: n.getBoundingClientRect(), opacity: style.opacity, textShadow: style.textShadow }];
      }));
    box.dataset.mode = mode; // only now, so `before` has the old look
    const slide = focus !== null && at !== focus;
    const wanted = [];
    for (let i = Math.max(0, at - BEFORE); i <= Math.min(sung.length - 1, at + AFTER); i++) wanted.push(i);
    for (const [i, node] of nodes) if (!wanted.includes(i)) { node.remove(); nodes.delete(i); }
    const sizes = measuring();
    const scales = new Map();
    for (const i of wanted) {
      const node = lineNode(i, sizes);
      node.className = `line ${i === at ? 'current' : i < at ? 'previous' : 'upcoming'}`;
      node.style.visibility = '';
      scales.set(i, i === at ? 1 : Number(node.dataset.contextScale));
      node.style.transform = `scale(${scales.get(i)})`;
      if (!node.isConnected) box.append(node);
    }
    sizes.done();
    const height = (i) => nodes.get(i).offsetHeight * scales.get(i);
    const gap = box.clientHeight * 0.025;
    const barSpace = box.clientHeight * 0.025;
    // The current line sits just above the middle, lower if the line before it needs the room.
    const above = nodes.has(at - 1) && height(at - 1) ? height(at - 1) + gap : 0;
    let top = Math.max(box.clientHeight * 0.42 - height(at) / 2, above);
    if (nodes.has(at - 1)) nodes.get(at - 1).style.top = `${top - above}px`;
    for (let i = at; i <= wanted.at(-1); i++) {
      const node = nodes.get(i);
      node.style.top = `${top}px`;
      if (top + height(i) > box.clientHeight && i !== at) node.style.visibility = 'hidden';
      top += height(i) + gap + (i === at ? barSpace : 0);
    }
    if (focus === null) return; // nothing to animate from on a new screen
    for (const i of wanted) {
      const node = nodes.get(i), from = before.get(i), scale = scales.get(i);
      if (!from || !from.rect.height) {
        // New, or hidden during a gap. It rises into place on a line change, and just fades in otherwise.
        animate(node, { opacity: 0, transform: `${slide ? 'translateY(4vh) ' : ''}scale(${scale})` });
        continue;
      }
      if (!slide) { // the same line in a new mode: it lights up or dims where it is
        animate(node, { opacity: from.opacity, textShadow: from.textShadow, transform: node.style.transform });
        continue;
      }
      // Lines are anchored at their top centre, so moving and scaling is all it takes.
      const dy = from.rect.top - node.getBoundingClientRect().top;
      animate(node, { opacity: from.opacity, textShadow: from.textShadow, transform: `translateY(${dy}px) scale(${from.rect.height / node.offsetHeight})` });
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
      layout(at, mode);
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
      const root = doc.documentElement;
      if ((msg.theme === 'day' || msg.theme === 'night') && msg.theme !== root.dataset.theme) {
        root.classList.add('theming');
        clearTimeout(themingTimer);
        themingTimer = setTimeout(() => root.classList.remove('theming'), THEME_FADE_MS);
        root.dataset.theme = msg.theme;
      }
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
