import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, { AtlasPresence } from '../worker/index';
import type { Env } from '../worker/types';

const origin = 'https://atlas.rinshiu.com';
const request = (init?: RequestInit) => new Request(origin + '/api/presence', init);
const upgrade = (from = origin) => request({ headers: { Origin: from, Upgrade: 'websocket' } });
const env = { ASSETS: { fetch: vi.fn() } } as unknown as Env;
const count = (online: number) => ({ ok: true, online });

describe('Worker presence route', () => {
  it('degrades without a binding and never caches the count', async () => {
    const res = await worker.fetch(request(), env);
    expect(res.status).toBe(503);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ ok: false, online: 0 });
  });

  it('rejects writes and foreign origins before reaching the namespace', async () => {
    expect((await worker.fetch(request({ method: 'POST' }), env)).status).toBe(405);
    for (const from of [
      'null',
      origin + '.example.org',
      'http://localhost.evil:80',
      'https://example.com',
    ]) {
      expect((await worker.fetch(upgrade(from), env)).status).toBe(403);
    }
  });

  it('forwards GET and upgrades to the same global instance', async () => {
    const fetch = vi.fn(() => Response.json(count(3)));
    const getByName = vi.fn(() => ({ fetch }));
    const bound = { ...env, ATLAS_PRESENCE: { getByName } } as unknown as Env;
    for (const req of [
      request(),
      upgrade(),
      upgrade('http://localhost:4321'),
      upgrade('http://127.0.0.1:8787'),
    ]) {
      expect(await (await worker.fetch(req, bound)).json()).toEqual(count(3));
      expect(getByName).toHaveBeenLastCalledWith('global');
      expect(fetch).toHaveBeenLastCalledWith(req);
    }
    expect(getByName).toHaveBeenCalledTimes(4);
    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
  });
});

class Socket {
  readyState = WebSocket.OPEN as number;
  send = vi.fn<(data: string) => void>();
  close = vi.fn(() => {
    this.readyState = WebSocket.CLOSED;
  });
  get last() {
    return JSON.parse(this.send.mock.calls.at(-1)![0]);
  }
}

function room(sockets: Socket[] = []) {
  vi.stubGlobal(
    'WebSocketPair',
    class {
      0 = new Socket();
      1 = new Socket();
    },
  );
  vi.stubGlobal(
    'WebSocketRequestResponsePair',
    class {
      constructor(
        readonly request: string,
        readonly response: string,
      ) {}
    },
  );
  // Node's Response only permits 200–599. Preserve the Workers upgrade fields.
  vi.stubGlobal(
    'Response',
    class extends Response {
      webSocket?: Socket;
      constructor(body: BodyInit | null, init: ResponseInit & { webSocket?: Socket }) {
        super(body, init.status === 101 ? undefined : init);
        if (init.status === 101) {
          Object.defineProperty(this, 'status', { value: 101 });
          this.webSocket = init.webSocket;
        }
      }
    },
  );
  const state = {
    getWebSockets: () => sockets,
    acceptWebSocket: vi.fn((socket: Socket) => sockets.push(socket)),
    setWebSocketAutoResponse: vi.fn(),
  };
  const object = new AtlasPresence(
    state as unknown as ConstructorParameters<typeof AtlasPresence>[0],
    env,
  );
  return { object, state, sockets };
}

afterEach(() => vi.unstubAllGlobals());

describe('AtlasPresence hibernating connections', () => {
  it('counts open sockets after wakeup, broadcasts both joins and excludes a closing peer immediately', async () => {
    const { object, state, sockets } = room();
    const read = () => object.fetch(request());
    expect(await read().json()).toEqual(count(0));
    const res = object.fetch(upgrade());
    expect(res.status).toBe(101);
    expect(res).toHaveProperty('webSocket', expect.any(Socket));
    expect(state.acceptWebSocket).toHaveBeenCalledTimes(1);
    expect(sockets[0].last).toEqual(count(1));
    object.fetch(request({ headers: { Upgrade: 'WebSocket' } }));
    const [a, b] = sockets;
    expect(a.last).toEqual(count(2));
    expect(b.last).toEqual(count(2));
    const resumed = room(sockets).object;
    const json = resumed.fetch(request());
    expect(json.headers.get('cache-control')).toBe('no-store');
    expect(json.headers.has('set-cookie')).toBe(false);
    expect(await json.json()).toEqual(count(2));
    resumed.webSocketClose(b as unknown as WebSocket);
    expect(b.close).toHaveBeenCalledOnce();
    expect(b.send).toHaveBeenCalledTimes(1);
    expect(a.last).toEqual(count(1));
    expect(await read().json()).toEqual(count(1));
  });

  it('auto-replies during hibernation and ignores unrecognized messages', () => {
    const { object, state } = room();
    expect(state.setWebSocketAutoResponse).toHaveBeenCalledWith({ request: 'ping', response: 'pong' });
    const socket = new Socket();
    for (const msg of ['ping', 'other', new ArrayBuffer(2)])
      object.webSocketMessage(socket as unknown as WebSocket, msg);
    expect(socket.send).toHaveBeenCalledExactlyOnceWith('pong');
  });

  it('keeps broadcasting after send failures and removes errored connections', () => {
    const stale = new Socket();
    stale.send.mockImplementation(() => {
      throw Error('closing');
    });
    const live = new Socket();
    const { object } = room([stale, live]);
    object.fetch(upgrade());
    expect(live.last).toEqual(count(3));
    object.webSocketError(stale as unknown as WebSocket);
    expect(live.last).toEqual(count(2));
    expect(stale.close).toHaveBeenCalledOnce();
  });

  it('guards direct upgrades and limits capacity to 5000', () => {
    const { object, state } = room(Array(5000).fill(new Socket()));
    expect(object.fetch(upgrade('https://evil.example')).status).toBe(403);
    expect(object.fetch(upgrade()).status).toBe(503);
    expect(state.acceptWebSocket).not.toHaveBeenCalled();
  });
});

it('broadcasts a departure once when an error is followed by close', () => {
  const live = new Socket();
  const socket = new Socket();
  const { object } = room([live, socket]);
  const peer = socket as unknown as WebSocket;
  object.webSocketError(peer);
  object.webSocketClose(peer);
  expect(live.send).toHaveBeenCalledExactlyOnceWith(JSON.stringify(count(1)));
});
