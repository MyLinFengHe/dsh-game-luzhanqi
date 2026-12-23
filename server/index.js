// DSH 工兵司令团 · online room server (zero npm dependencies).
// HTTP: POST /api/rooms, POST /api/rooms/join, GET /health
// WS:   /ws  (first message {"type":"auth","token":"..."} then game messages)
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { attachWebSocketServer } from './ws.js';
import { RoomHub, HubError } from './hub.js';

const MAX_BODY_BYTES = 16 * 1024;
const AUTH_TIMEOUT_MS = 10000;

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'access-control-max-age': '86400',
};

function sendJson(res, status, payload) {
  res.statusCode = status;
  for (const [k, v] of Object.entries(CORS_HEADERS)) res.setHeader(k, v);
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(payload));
}

function errorBody(code, message) {
  return { error: { code, message } };
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let done = false;
    req.on('data', (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        done = true;
        resolve({ error: { status: 413, code: 'BODY_TOO_LARGE', message: '请求体过大' } });
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text.trim()) { resolve({ value: {} }); return; }
      try {
        const value = JSON.parse(text);
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          resolve({ error: { status: 400, code: 'BAD_BODY', message: '请求体必须是 JSON 对象' } });
          return;
        }
        resolve({ value });
      } catch (_err) {
        resolve({ error: { status: 400, code: 'BAD_JSON', message: '请求体不是有效的 JSON' } });
      }
    });
    req.on('error', () => {
      if (done) return;
      done = true;
      resolve({ error: { status: 400, code: 'BAD_REQUEST', message: '读取请求失败' } });
    });
  });
}

function hubErrorStatus(code) {
  switch (code) {
    case 'ROOM_NOT_FOUND': return 404;
    case 'ROOM_FULL': return 409;
    case 'INVALID_GAME': return 400;
    case 'SERVER_BUSY': return 503;
    default: return 400;
  }
}

/**
 * Build an online room server. `listen(port, host)` starts it; `close()` stops it.
 * `dataFile` enables JSON persistence; omit it for an in-memory (test) server.
 */
export function createOnlineServer(options = {}) {
  const log = options.log || (() => {});
  const hub = options.hub || new RoomHub({ dataFile: options.dataFile || null, onLog: log });
  let ws = null;

  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      for (const [k, v] of Object.entries(CORS_HEADERS)) res.setHeader(k, v);
      res.end();
      return;
    }
    let url;
    try {
      url = new URL(req.url || '/', 'http://localhost');
    } catch (_err) {
      sendJson(res, 400, errorBody('BAD_URL', '无效的请求地址'));
      return;
    }
    try {
      if (req.method === 'GET' && url.pathname === '/health') {
        sendJson(res, 200, {
          ok: true,
          name: 'dsh-game-luzhanqi-online',
          rooms: hub.rooms.size,
          connections: ws ? ws.connections.size : 0,
          now: Date.now(),
        });
        return;
      }
      if (req.method === 'GET' && url.pathname === '/') {
        sendJson(res, 200, { ok: true, name: 'dsh-game-luzhanqi-online', ws: '/ws' });
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/rooms') {
        const body = await readJsonBody(req);
        if (body.error) { sendJson(res, body.error.status, errorBody(body.error.code, body.error.message)); return; }
        try {
          const room = hub.createRoom({ nickname: body.value.nickname, game: body.value.game });
          sendJson(res, 201, room);
        } catch (err) {
          if (err instanceof HubError) {
            sendJson(res, hubErrorStatus(err.code), errorBody(err.code, err.message));
            return;
          }
          throw err;
        }
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/rooms/join') {
        const body = await readJsonBody(req);
        if (body.error) { sendJson(res, body.error.status, errorBody(body.error.code, body.error.message)); return; }
        try {
          const member = hub.joinRoom({ code: body.value.code, nickname: body.value.nickname });
          sendJson(res, 200, member);
        } catch (err) {
          if (err instanceof HubError) {
            sendJson(res, hubErrorStatus(err.code), errorBody(err.code, err.message));
            return;
          }
          throw err;
        }
        return;
      }
      sendJson(res, 404, errorBody('NOT_FOUND', '接口不存在'));
    } catch (err) {
      log('http error:', err && err.stack ? err.stack : String(err));
      if (!res.headersSent) sendJson(res, 500, errorBody('INTERNAL', '服务器内部错误'));
    }
  });

  ws = attachWebSocketServer(server, {
    path: '/ws',
    pingIntervalMs: options.pingIntervalMs || 25000,
    onConnection: (conn) => {
      const authTimer = setTimeout(() => {
        if (!conn.binding) {
          hub.sendError(conn, 'AUTH_TIMEOUT', '认证超时');
          try { conn.close(4001, 'auth timeout'); } catch (_err) { /* ignore */ }
        }
      }, AUTH_TIMEOUT_MS);
      if (typeof authTimer.unref === 'function') authTimer.unref();
      conn.onClose(() => {
        clearTimeout(authTimer);
        hub.detach(conn);
      });
      conn.onMessage((text) => {
        hub.handleRaw(conn, text);
        if (conn.binding) clearTimeout(authTimer);
      });
    },
  });

  const cleanupTimer = setInterval(() => {
    try { hub.cleanup(); } catch (err) { log('cleanup failed:', err && err.message ? err.message : String(err)); }
  }, options.cleanupIntervalMs || 60000);
  if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();

  return {
    server,
    hub,
    ws,
    async listen(port = 0, host = '0.0.0.0') {
      await new Promise((resolve, reject) => {
        const onError = (err) => { server.removeListener('listening', onListen); reject(err); };
        const onListen = () => { server.removeListener('error', onError); resolve(); };
        server.once('error', onError);
        server.once('listening', onListen);
        server.listen(port, host);
      });
      const address = server.address();
      return { port: address.port, host: address.address };
    },
    async close() {
      clearInterval(cleanupTimer);
      ws.close();
      await new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const port = Number(process.env.PORT || 8080);
  const host = process.env.HOST || '0.0.0.0';
  const dataFile = process.env.DATA_FILE || './data/rooms.json';
  const app = createOnlineServer({
    dataFile,
    log: (...args) => console.log(new Date().toISOString(), ...args),
  });
  const addr = await app.listen(port, host);
  console.log(`[luzhanqi-online] listening on http://${addr.host}:${addr.port} (ws path /ws), data=${dataFile}`);
  const shutdown = () => {
    app.close().then(() => process.exit(0), () => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
