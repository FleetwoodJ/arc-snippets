// Lets the browser extension share the desktop library. Listens on 127.0.0.1 only, and every request
// must carry the pairing code shown in the desktop app's Settings.
import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';

export const SYNC_PORT = 47321;
const MAX_BODY = 25 * 1024 * 1024;

const sameToken = (a, b) => {
  const x = Buffer.from(String(a || '')),
    y = Buffer.from(String(b || ''));
  return x.length === y.length && timingSafeEqual(x, y);
};

/** handlers: { token(), getLibrary(), putLibrary(lib) -> lib, seen() , version } */
export function startSyncServer(handlers) {
  const server = http.createServer((req, res) => {
    const origin = req.headers.origin || '';
    const host = req.headers.host || '';
    // Only the extension (or no browser origin at all) may talk to us; guards against DNS rebinding too.
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host) || (origin && !/^(chrome|moz)-extension:\/\//.test(origin))) {
      res.writeHead(403).end();
      return;
    }
    const cors = origin
      ? {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Headers': 'content-type, x-arc-token',
          'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
          Vary: 'Origin',
        }
      : {};
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors).end();
      return;
    }
    const send = (code, body) => {
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors });
      res.end(JSON.stringify(body));
    };
    if (!sameToken(req.headers['x-arc-token'], handlers.token())) {
      send(401, { error: 'The pairing code is not right. Copy it again from the desktop app.' });
      return;
    }
    handlers.seen();
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'GET' && url.pathname === '/v1/ping') {
      send(200, { ok: true, app: 'Arc Snippets', version: handlers.version });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/v1/library') {
      send(200, handlers.getLibrary());
      return;
    }
    if (req.method === 'PUT' && url.pathname === '/v1/library') {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > MAX_BODY) {
          req.destroy();
          return;
        }
        chunks.push(c);
      });
      req.on('end', () => {
        try {
          send(200, handlers.putLibrary(JSON.parse(Buffer.concat(chunks).toString('utf8'))));
        } catch (e) {
          send(400, { error: e.message });
        }
      });
      return;
    }
    send(404, { error: 'Not found' });
  });
  server.on('error', (e) => console.error('[sync] server error', e.message));
  server.listen(SYNC_PORT, '127.0.0.1');
  return server;
}
