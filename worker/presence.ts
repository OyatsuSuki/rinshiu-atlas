import { DurableObject } from 'cloudflare:workers';
import { jsonResponse } from './submit';
import type { Env } from './types';

export function guardPresence(request: Request) {
  if (request.method !== 'GET') return jsonResponse({ ok: false, online: 0 }, 405);
  const origin = request.headers.get('Origin');
  if (
    origin !== null &&
    origin !== 'https://atlas.rinshiu.com' &&
    !/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin)
  )
    return jsonResponse({ ok: false, online: 0 }, 403);
}

export class AtlasPresence extends DurableObject<Env> {
  private readonly closed = new WeakSet<WebSocket>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  // Hibernation preserves the sockets. No separate counter or visitor records.
  private active() {
    return this.ctx.getWebSockets().filter((ws) => !this.closed.has(ws) && ws.readyState === WebSocket.OPEN);
  }

  private onlineCount() {
    return this.active().length;
  }

  private broadcast() {
    const peers = this.active();
    const message = JSON.stringify({ ok: true, online: peers.length });
    for (const peer of peers) {
      try {
        peer.send(message);
      } catch {
        /* A peer closed during the broadcast. */
      }
    }
  }

  fetch(request: Request) {
    const rejection = guardPresence(request);
    if (rejection) return rejection;
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return jsonResponse({ ok: true, online: this.onlineCount() });
    }
    if (this.onlineCount() >= 5000) return jsonResponse({ ok: false, online: 0 }, 503);
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    this.broadcast();
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (message === 'ping') {
      try {
        ws.send('pong');
      } catch {
        /* Already closing. */
      }
    }
  }

  webSocketClose(ws: WebSocket) {
    if (this.closed.has(ws)) return;
    this.closed.add(ws);
    try {
      if (ws.readyState === WebSocket.OPEN) ws.close(1000);
    } catch {
      /* The runtime may already have completed the handshake. */
    }
    this.broadcast();
  }

  webSocketError(ws: WebSocket) {
    this.webSocketClose(ws);
  }
}
