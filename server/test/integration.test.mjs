// End-to-end test: HTTP room API + WebSocket game flow with Node's built-in WebSocket client.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOnlineServer } from '../index.js';

function openWs(url) {
  const ws = new WebSocket(url);
  const queue = [];
  const waiters = [];
  ws.addEventListener('message', (ev) => {
    let msg;
    try { msg = JSON.parse(String(ev.data)); } catch (_err) { return; }
    for (let i = 0; i < waiters.length; i++) {
      if (waiters[i].pred(msg)) {
        const w = waiters.splice(i, 1)[0];
        clearTimeout(w.timer);
        w.resolve(msg);
        return;
      }
    }
    queue.push(msg);
  });
  const opened = new Promise((resolve, reject) => {
    ws.addEventListener('open', () => resolve());
    ws.addEventListener('error', () => reject(new Error('websocket error')));
  });
  function next(pred, timeoutMs = 5000) {
    pred = pred || (() => true);
    const idx = queue.findIndex(pred);
    if (idx >= 0) return Promise.resolve(queue.splice(idx, 1)[0]);
    return new Promise((resolve, reject) => {
      const w = { pred, resolve, reject, timer: null };
      w.timer = setTimeout(() => {
        const i = waiters.indexOf(w);
        if (i >= 0) waiters.splice(i, 1);
        reject(new Error('timed out waiting for a websocket message'));
      }, timeoutMs);
      waiters.push(w);
    });
  }
  return { ws, opened, next };
}

async function api(base, pathname, body) {
  const res = await fetch(base + pathname, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  let data = null;
  try { data = await res.json(); } catch (_err) { /* ignore */ }
  return { status: res.status, data, headers: res.headers };
}

async function auth(wsUrl, token) {
  const c = openWs(wsUrl);
  await c.opened;
  c.ws.send(JSON.stringify({ type: 'auth', token }));
  const welcome = await c.next((m) => m.type === 'welcome');
  return { ...c, welcome };
}

test('在线服务器：2 人 + 2 观战、隐藏信息脱敏、断线重连', async () => {
  assert.equal(typeof WebSocket, 'function', 'Node 22 global WebSocket is required');
  const app = createOnlineServer({});
  const addr = await app.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${addr.port}`;
  const wsUrl = `ws://127.0.0.1:${addr.port}/ws`;
  try {
    const health = await (await fetch(base + '/health')).json();
    assert.equal(health.ok, true);
    const badGame = await api(base, '/api/rooms', { nickname: '甲', game: 'chess' });
    assert.equal(badGame.status, 400);
    assert.equal(badGame.data.error.code, 'INVALID_GAME');

    // A creates the room
    const created = await api(base, '/api/rooms', { nickname: '甲' });
    assert.equal(created.status, 201);
    assert.equal(created.data.seat, 'A');
    assert.equal(created.headers.get('access-control-allow-origin'), '*');
    const a = await auth(wsUrl, created.data.token);
    assert.equal(a.welcome.role, 'player');
    assert.equal(a.welcome.seat, 'A');
    assert.equal(a.welcome.status, 'waiting');

    // B joins -> game starts, A receives state broadcast
    const joined = await api(base, '/api/rooms/join', { code: created.data.code, nickname: '乙' });
    assert.equal(joined.status, 200);
    assert.equal(joined.data.seat, 'B');
    const started = await a.next((m) => m.type === 'state');
    assert.equal(started.status, 'playing');
    assert.equal(started.version, 1);
    assert.equal(started.view.turnSeat, 'A');
    assert.ok(!JSON.stringify(started.view).includes('seed'));
    for (const cell of started.view.board) {
      if (cell) assert.deepEqual(cell, { revealed: false });
    }

    const b = await auth(wsUrl, joined.data.token);
    assert.equal(b.welcome.seat, 'B');
    assert.equal(b.welcome.version, 1);

    // A flips index 0; both see the same public view
    a.ws.send(JSON.stringify({ type: 'action', reqId: 'a1', expectedVersion: 1, action: { type: 'flip', index: 0 } }));
    const [sa, sb] = await Promise.all([
      a.next((m) => m.type === 'state' && m.version === 2),
      b.next((m) => m.type === 'state' && m.version === 2),
    ]);
    assert.deepEqual(sa.view, sb.view);
    assert.equal(sa.view.board[0].revealed, true);
    assert.ok(['red', 'black'].includes(sa.view.colors.A));
    assert.equal(sa.view.colors.B, sa.view.colors.A === 'red' ? 'black' : 'red');
    for (const cell of sa.view.board) {
      if (cell && !cell.revealed) assert.deepEqual(cell, { revealed: false });
    }
    assert.ok(!JSON.stringify(sa).includes('seed'));

    // A cannot move twice: after A's flip it is B's turn
    a.ws.send(JSON.stringify({ type: 'action', reqId: 'a-again', expectedVersion: 2, action: { type: 'flip', index: 1 } }));
    const notYourTurn = await a.next((m) => m.type === 'error' && m.code === 'NOT_YOUR_TURN');
    assert.equal(notYourTurn.code, 'NOT_YOUR_TURN');

    // Spectators 1 and 2 connect, 3rd is refused
    const s1 = await api(base, '/api/rooms/join', { code: created.data.code, nickname: '看1' });
    assert.equal(s1.data.role, 'spectator');
    assert.equal(s1.data.seat, null);
    const cs1 = await auth(wsUrl, s1.data.token);
    assert.equal(cs1.welcome.role, 'spectator');
    const s2 = await api(base, '/api/rooms/join', { code: created.data.code });
    assert.equal(s2.data.role, 'spectator');
    const s3 = await api(base, '/api/rooms/join', { code: created.data.code });
    assert.equal(s3.status, 409);
    assert.equal(s3.data.error.code, 'ROOM_FULL');

    // Spectator cannot act
    cs1.ws.send(JSON.stringify({ type: 'action', reqId: 's1', expectedVersion: 2, action: { type: 'flip', index: 1 } }));
    const ro = await cs1.next((m) => m.type === 'error');
    assert.equal(ro.code, 'READ_ONLY');

    // B flips; spectator receives the same state
    b.ws.send(JSON.stringify({ type: 'action', reqId: 'b1', expectedVersion: 2, action: { type: 'flip', index: 1 } }));
    const sb2 = await b.next((m) => m.type === 'state' && m.version === 3);
    const ss2 = await cs1.next((m) => m.type === 'state' && m.version === 3);
    assert.equal(sb2.view.turnSeat, 'A');
    assert.deepEqual(ss2.view, sb2.view);

    // A flips a third cell; then disconnects and reconnects with the same token
    a.ws.send(JSON.stringify({ type: 'action', reqId: 'a2', expectedVersion: 3, action: { type: 'flip', index: 2 } }));
    await a.next((m) => m.type === 'state' && m.version === 4);
    a.ws.close();
    await new Promise((resolve) => setTimeout(resolve, 80));
    const a2 = await auth(wsUrl, created.data.token);
    assert.equal(a2.welcome.seat, 'A');
    assert.equal(a2.welcome.version, 4);
    assert.equal(a2.welcome.view.board[2].revealed, true);

    a2.ws.close();
    b.ws.close();
    cs1.ws.close();
  } finally {
    await app.close();
  }
});
