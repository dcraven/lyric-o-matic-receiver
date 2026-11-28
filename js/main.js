// Receiver shell: starts CAF, keeps the TV awake (keepawake.js), listens on our namespace, and passes
// the messages to the screens (display.js).
import { NAMESPACE, MessageRouter, StateLog } from './messages.js';
import { setUpKeepAwake } from './keepawake.js';
import { backstopState } from './backstop.js';
import { createDisplay } from './display.js';
import { startBackground } from './idle.js';

const lostEl = document.getElementById('lost');
const lostCountdownEl = document.getElementById('lost-countdown');
const t0 = Date.now();
let context = null;

// The event log isn't shown on screen; connected senders get it (tools/cast-debug/receiver-log.js).
function logEvent(...parts) {
  const text = `${((Date.now() - t0) / 1000).toFixed(0)}s ${parts.filter(Boolean).join(' ')}`;
  console.log(text);
  try { context?.sendCustomMessage(NAMESPACE, undefined, { type: 'log', text }); } catch {}
}

document.addEventListener('visibilitychange', () => logEvent('document', document.visibilityState));

const display = createDisplay();
startBackground(document.getElementById('background'));
const drawFrame = () => {
  requestAnimationFrame(drawFrame); // first, so one failed frame doesn't stop the drawing for good
  display.frame();
};
requestAnimationFrame(drawFrame);

const stateLog = new StateLog();
const router = new MessageRouter({
  heartbeat: (msg) => {
    display.heartbeat(msg);
    logEvent('heartbeat');
  },
  settings: (msg) => {
    display.settings(msg);
    logEvent('settings');
  },
  state: (msg) => {
    display.state(msg);
    const text = stateLog.describe(msg);
    if (text) logEvent('state', text);
  },
});

// If the phone goes quiet (left the Wi-Fi, app killed), say so at 3 min and close at 4 min,
// so the TV never sits on a stale screen. Any message from the phone clears the warning.
let lastBackstop = 'ok';
function checkBackstop() {
  const b = backstopState(router.silenceMs() ?? Date.now() - t0);
  if (b.state !== lastBackstop) logEvent('backstop', b.state);
  lastBackstop = b.state;
  lostEl.hidden = b.state !== 'lost';
  if (b.state === 'lost') lostCountdownEl.textContent = `Closing in ${Math.ceil(b.closesInMs / 1000)} s`;
  if (b.state === 'close') context.stop();
}

// Only start CAF on a Cast device; in a normal browser the page just shows the idle screen.
const onCastDevice = window.cast?.framework && /CrKey|Android|AFT|TV/.test(navigator.userAgent);
if (onCastDevice) {
  context = cast.framework.CastReceiverContext.getInstance();
  // Logged for debugging on the TV (no devtools there).
  const T = cast.framework.system.EventType;
  for (const type of [T.READY, T.SENDER_CONNECTED, T.SENDER_DISCONNECTED, T.SHUTDOWN, T.ERROR, T.STANDBY_CHANGED, T.VISIBILITY_CHANGED]) {
    context.addEventListener(type, (e) => logEvent(type, e.senderId ?? '', e.reason ?? '', e.userAgent ?? ''));
  }
  // The TV's browser version, for telling what it supports. Repeated so a log that joins late sees it.
  context.addEventListener(T.SENDER_CONNECTED, () => logEvent('browser', navigator.userAgent));
  context.addCustomMessageListener(NAMESPACE, (event) => {
    const result = router.receive(event.data);
    if (!result.ok) console.warn('Ignored message from', event.senderId, result.error);
  });
  setUpKeepAwake(context, document.getElementById('keepawake'), logEvent);
  const options = new cast.framework.CastReceiverOptions();
  // A safeguard: the keep-awake loop also stops CAF from treating the app as idle (design D6, D11).
  options.disableIdleTimeout = true;
  options.customNamespaces = { [NAMESPACE]: cast.framework.system.MessageType.JSON };
  context.start(options);
  setInterval(checkBackstop, 1000);
}
