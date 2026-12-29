import { CODE_CHARS, ROOM_CODE } from '../../../packages/net/src/protocol.ts';
import type { Room } from './room.ts';

export { Room } from './room.ts';

export interface Env {
  ASSETS: Fetcher;
  ROOMS: DurableObjectNamespace<Room>;
  LIMIT: RateLimit;
}

const newCode = (): string => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => CODE_CHARS[b & 31]).join('');
export const TOKEN = /^[\w-]{16,64}$/;

export default {
  async fetch(req, env): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);

    // Hanya halaman game ini sendiri yang boleh membuat atau masuk room
    const origin = req.headers.get('Origin');
    if (origin && new URL(origin).host !== url.host) return new Response('Ditolak', { status: 403 });
    const ip = req.headers.get('CF-Connecting-IP') ?? 'lokal';
    if (!(await env.LIMIT.limit({ key: ip })).success) return Response.json({ error: 'limit' }, { status: 429 });

    if (url.pathname === '/api/room' && req.method === 'POST') {
      const token = (await req.text()).slice(0, 65);
      if (!TOKEN.test(token)) return Response.json({ error: 'token' }, { status: 400 });
      for (let i = 0; i < 8; i++) {
        const code = newCode();
        if (await env.ROOMS.getByName(code).claim(token)) return Response.json({ code });
      }
      return Response.json({ error: 'penuh' }, { status: 503 });
    }
    const code = url.pathname.match(/^\/api\/room\/(\w+)$/)?.[1];
    if (code && ROOM_CODE.test(code) && req.headers.get('Upgrade') === 'websocket') return env.ROOMS.getByName(code).fetch(req);
    return new Response('Tidak ada', { status: 404 });
  },
} satisfies ExportedHandler<Env>;
