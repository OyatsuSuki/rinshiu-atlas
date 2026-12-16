import { reduceMotion } from './celestial-resonance';

const endpoint = '/api/presence';
const delays = [2000, 5000, 15000, 30000];
let currentOnline: number | null = null;
let socket: WebSocket | undefined;
let probe: AbortController | undefined;
let heartbeat = 0,
  retry = 0,
  attempt = 0;
let paused = false,
  unavailable = false;

function renderPresence() {
  for (const slot of document.querySelectorAll<HTMLElement>('[data-presence-slot]')) {
    const visible = !slot.hidden;
    slot.hidden = currentOnline === null;
    if (currentOnline === null) continue;
    const count = slot.querySelector<HTMLElement>('[data-presence-count]')!;
    const value = String(currentOnline).padStart(2, '0');
    if (count.textContent === value) continue;
    count.textContent = value;
    if (visible && !reduceMotion?.matches) {
      count.animate(
        [
          { opacity: 0.55, transform: 'translateY(2px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 250, easing: 'ease-out' },
      );
    }
  }
}

function reconnect() {
  if (paused || document.hidden || unavailable || retry) return;
  retry = window.setTimeout(
    () => {
      retry = 0;
      connect();
    },
    delays[Math.min(attempt++, delays.length - 1)],
  );
}

async function connect() {
  if (socket || probe || retry || paused || unavailable || document.hidden) return;
  // Worker-first routing overrides the disabled JSON in public/api/presence.
  // Probe before upgrading so a static preview never attempts a WebSocket.
  const controller = new AbortController();
  probe = controller;
  try {
    const res = await fetch(endpoint, {
      cache: 'no-store',
      credentials: 'omit',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
    });
    const status = res.ok && (await res.json().catch(() => null));
    if (controller.signal.aborted) return;
    if (status?.ok !== true) {
      unavailable = true;
      return;
    }

    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const peer = new WebSocket(protocol + '//' + location.host + endpoint);
    socket = peer;
    let opened = false;
    peer.onopen = () => {
      if (peer !== socket) return;
      opened = true;
      attempt = 0;
      heartbeat = window.setInterval(() => {
        if (peer.readyState === WebSocket.OPEN) peer.send('ping');
      }, 30000);
    };
    peer.onmessage = ({ data }) => {
      if (peer !== socket || data === 'pong') return;
      try {
        const { ok, online } = JSON.parse(data);
        if (!ok || !Number.isSafeInteger(online) || online < 1 || online === currentOnline) return;
        currentOnline = online;
        renderPresence();
      } catch {
        /* Ignore non-count messages. */
      }
    };
    peer.onclose = () => {
      if (peer !== socket) return;
      disconnect();
      if (!opened) unavailable = true;
      else reconnect();
    };
  } catch {
    if (!controller.signal.aborted) reconnect();
  } finally {
    if (probe === controller) probe = undefined;
  }
}

function disconnect() {
  clearInterval(heartbeat);
  clearTimeout(retry);
  retry = 0;
  probe?.abort();
  probe = undefined;
  const peer = socket;
  socket = undefined;
  peer?.close();
  currentOnline = null;
  renderPresence();
}

// Populate the replacement strip before its first paint, even on a cold route.
document.addEventListener('astro:after-swap', renderPresence);
document.addEventListener('astro:page-load', renderPresence);
window.addEventListener('pagehide', () => {
  paused = true;
  disconnect();
});
window.addEventListener('pageshow', () => {
  paused = false;
  connect();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) connect();
});
connect();
