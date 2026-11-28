// Idle screen background (design D9): bundled pictures that drift and zoom, crossfading to the next one.
const PICTURES = ['dusk', 'waves', 'city', 'aurora', 'records', 'hills']
  .map((name) => new URL(`../media/idle/${name}.svg`, import.meta.url).href);
export const CHANGE_MS = 90_000; // spec: at least every 2 minutes

export function startBackground(container) {
  const layers = [...container.children];
  let picture = 0, layer = 0;
  const show = () => {
    const next = layers[layer];
    next.style.backgroundImage = `url("${PICTURES[picture]}")`;
    for (const l of layers) l.classList.toggle('shown', l === next);
    picture = (picture + 1) % PICTURES.length;
    layer = (layer + 1) % layers.length;
  };
  show();
  setInterval(show, CHANGE_MS);
}
