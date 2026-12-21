/**
 * How many people are here, from open connections only. Shown when somebody else is here too.
 * A static preview answers `ok: false`, and then nothing connects.
 */
const slot = document.querySelector<HTMLElement>('[data-online]');
const DELAYS = [2000, 5000, 15_000, 30_000];
let socket: WebSocket | undefined;
let attempt = 0;
let timer = 0;

function show(online: number) {
  if (!slot) return;
  slot.hidden = online < 2;
  slot.firstElementChild!.textContent = slot.dataset.online!.replace('{n}', String(online));
}

function connect() {
  clearTimeout(timer);
  if (socket || document.hidden) return;
  const peer = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/presence`);
  socket = peer;
  const heartbeat = window.setInterval(() => { if (peer.readyState === WebSocket.OPEN) peer.send('ping'); }, 30_000);
  peer.onmessage = ({ data }) => {
    if (data === 'pong') return;
    attempt = 0;
    const { ok, online } = JSON.parse(data);
    if (ok && Number.isSafeInteger(online)) show(online);
  };
  peer.onclose = () => {
    clearInterval(heartbeat);
    socket = undefined;
    show(0);
    if (attempt < DELAYS.length) timer = window.setTimeout(connect, DELAYS[attempt++]);
  };
}

async function start() {
  try {
    const res = await fetch('/api/presence', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!res.ok || (await res.json()).ok !== true) return;
  } catch {
    return;
  }
  connect();
  document.addEventListener('visibilitychange', connect);
  addEventListener('pageshow', connect);
  addEventListener('pagehide', () => socket?.close());
}
void start();
