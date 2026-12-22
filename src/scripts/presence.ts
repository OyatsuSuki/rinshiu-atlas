import { activated } from './activated';

/** A static preview answers ok: false. Only a live presence endpoint enables sockets. */
const slot = document.querySelector<HTMLElement>('[data-online]');
const DELAYS = [2000, 5000, 15_000, 30_000];
let socket: WebSocket | undefined;
let connId = 0;
let attempt = 0;
let retry = 0;
let heartbeat = 0;
let enabled = false;
let pageHidden = false;

function show(online: number) {
  if (!slot) return;
  slot.hidden = online < 2;
  if (online >= 2) slot.firstElementChild!.textContent = slot.dataset.online!.replace('{n}', String(online));
}

function pause() {
  ++connId;
  clearTimeout(retry);
  clearInterval(heartbeat);
  socket?.close(1000);
  socket = undefined;
  show(0);
}

function connect() {
  if (!enabled || socket || document.hidden || pageHidden) return;
  clearTimeout(retry);
  const id = ++connId;
  const peer = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/presence`);
  socket = peer;
  heartbeat = window.setInterval(() => {
    if (id === connId && peer.readyState === WebSocket.OPEN) peer.send('ping');
  }, 30_000);
  peer.onmessage = ({ data }) => {
    if (id !== connId || data === 'pong') return;
    try {
      const message = JSON.parse(data);
      if (message?.ok && Number.isSafeInteger(message.online)) {
        attempt = 0;
        show(message.online);
      }
    } catch {
      // Ignore malformed frames without resetting the retry budget.
    }
  };
  peer.onclose = () => {
    if (id !== connId) return;
    ++connId;
    clearInterval(heartbeat);
    socket = undefined;
    show(0);
    if (attempt < DELAYS.length) retry = window.setTimeout(connect, DELAYS[attempt++]);
  };
}

function resume() {
  attempt = 0;
  connect();
}

async function start() {
  try {
    const res = await fetch('/api/presence', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!res.ok || (await res.json()).ok !== true) return;
  } catch {
    return;
  }
  enabled = true;
  connect();
}

document.addEventListener('visibilitychange', () => document.hidden ? pause() : resume());
addEventListener('pagehide', () => { pageHidden = true; pause(); });
addEventListener('pageshow', () => { pageHidden = false; resume(); });
addEventListener('online', resume);
void activated.then(start);
