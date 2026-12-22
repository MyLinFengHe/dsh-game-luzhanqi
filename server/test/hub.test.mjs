// Unit tests for the authoritative room hub (no sockets).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { RoomHub, toPublicView, HubError } from '../hub.js';
import { createGame } from '../../src/engine.js';

function fakeConn() {
  return {
    open: true,
    binding: null,
    messages: [],
    send(obj) { this.messages.push(obj); },
    close(code, reason) { this.open = false; this.closedCode = code; this.closedReason = reason; },
    last(type) { return [...this.messages].reverse().find((m) => m.type === type); },
  };
}

test('toPublicView：暗棋不包含颜色/种类，seed 不会出现在视图里', () => {
  const game = createGame(12345);
  const view = toPublicView(game);
  assert.equal(view.board.length, 60);
  for (const cell of view.board) {
    if (!cell) continue;
    assert.deepEqual(cell, { revealed: false });
  }
  const text = JSON.stringify(view);
  assert.ok(!text.includes('seed'), 'no seed');
  assert.ok(!text.includes('siling') && !text.includes('junqi') && !text.includes('zhadan'), 'no hidden piece types');
  assert.ok(!/"(red|black)"/.test(text), 'no hidden colors');
  assert.equal(view.turnSeat, 'A');
  assert.equal(view.colors.A, null);
  assert.equal(view.colors.B, null);
});

test('房间流程：创建 → 加入 → 首翻定色 → 走棋 → 观战只读 → 满员', () => {
  const hub = new RoomHub();
  const a = hub.createRoom({ nickname: '甲' });
  assert.equal(a.seat, 'A');
  assert.equal(a.role, 'player');
  assert.equal(a.status, 'waiting');
  // A can connect while waiting
  const ca = fakeConn();
  assert.equal(hub.attach(ca, a.token), true);
  const wa = ca.last('welcome');
  assert.equal(wa.status, 'waiting');
  assert.equal(wa.view, null);
  assert.equal(ca.binding.seat, 'A');

  // B joins -> game starts; A gets a state broadcast
  const b = hub.joinRoom({ code: a.code.toLowerCase(), nickname: '乙' });
  assert.equal(b.seat, 'B');
  assert.equal(b.role, 'player');
  assert.equal(b.status, 'playing');
  const started = ca.last('state');
  assert.equal(started.status, 'playing');
  assert.equal(started.version, 1);
  assert.equal(started.view.turnSeat, 'A');
  assert.equal(ca.last('state').view.board.some((c) => c && Object.keys(c).length > 1), false);

  const cb = fakeConn();
  assert.equal(hub.attach(cb, b.token), true);
  const wb = cb.last('welcome');
  assert.equal(wb.seat, 'B');
  assert.equal(wb.version, 1);

  // Spectators (max 2)
  const s1 = hub.joinRoom({ code: a.code, nickname: '看1' });
  assert.equal(s1.role, 'spectator');
  assert.equal(s1.seat, null);
  const cs1 = fakeConn();
  assert.equal(hub.attach(cs1, s1.token), true);
  assert.equal(cs1.last('welcome').role, 'spectator');
  const s2 = hub.joinRoom({ code: a.code });
  assert.equal(s2.role, 'spectator');
  assert.throws(() => hub.joinRoom({ code: a.code }), (err) => err instanceof HubError && err.code === 'ROOM_FULL');
  assert.equal(hub.presenceOf(hub.rooms.get(a.code)).spectators, 2);

  // A flips first hidden cell (index 0)
  hub.handleRaw(ca, JSON.stringify({ type: 'action', reqId: 'a1', expectedVersion: 1, action: { type: 'flip', index: 0 } }));
  const stA = ca.last('state');
  const stB = cb.last('state');
  const stS = cs1.last('state');
  assert.equal(stA.version, 2);
  assert.equal(stA.view.board[0].revealed, true);
  assert.ok(['red', 'black'].includes(stA.view.colors.A));
  assert.equal(stA.view.colors.B, stA.view.colors.A === 'red' ? 'black' : 'red');
  assert.equal(stA.view.turnSeat, 'B');
  assert.deepEqual(stB.view, stA.view);
  assert.deepEqual(stS.view, stA.view);
  // Every still-hidden cell is still a bare marker; no seed in messages
  for (const cell of stA.view.board) {
    if (cell && !cell.revealed) assert.deepEqual(cell, { revealed: false });
  }
  assert.ok(!JSON.stringify(stA).includes('seed'));

  // Out-of-turn action from B? Now it's B's turn: A must be rejected.
  const before = ca.messages.length;
  hub.handleRaw(ca, JSON.stringify({ type: 'action', reqId: 'a2', expectedVersion: 2, action: { type: 'flip', index: 1 } }));
  assert.equal(ca.messages[before].type, 'error');
  assert.equal(ca.messages[before].code, 'NOT_YOUR_TURN');
  assert.equal(hub.rooms.get(a.code).version, 2);

  // B: stale version first
  hub.handleRaw(cb, JSON.stringify({ type: 'action', reqId: 'b0', expectedVersion: 1, action: { type: 'flip', index: 1 } }));
  const stale = cb.messages.find((m) => m.type === 'error' && m.code === 'STALE_VERSION');
  assert.ok(stale, 'stale version error');
  assert.equal(stale.version, 2);
  assert.equal(hub.rooms.get(a.code).version, 2);

  // B: valid flip
  hub.handleRaw(cb, JSON.stringify({ type: 'action', reqId: 'b1', expectedVersion: 2, action: { type: 'flip', index: 1 } }));
  assert.equal(hub.rooms.get(a.code).version, 3);
  assert.equal(ca.last('state').view.turnSeat, 'A');
  assert.equal(ca.last('state').view.board[1].revealed, true);

  // Illegal action (flip an already revealed cell)
  const beforeA = ca.messages.length;
  hub.handleRaw(ca, JSON.stringify({ type: 'action', reqId: 'a3', expectedVersion: 3, action: { type: 'flip', index: 0 } }));
  assert.equal(ca.messages[beforeA].code, 'ILLEGAL_ACTION');

  // Spectator may not act
  hub.handleRaw(cs1, JSON.stringify({ type: 'action', reqId: 's1', expectedVersion: 3, action: { type: 'flip', index: 2 } }));
  assert.equal(cs1.messages[cs1.messages.length - 1].code, 'READ_ONLY');

  // Resign by A -> B wins, room finished
  hub.handleRaw(ca, JSON.stringify({ type: 'resign' }));
  const fin = ca.last('state');
  assert.equal(fin.status, 'finished');
  assert.equal(fin.view.over, true);
  assert.equal(fin.view.winner, 'B');

  // Rematch: one vote, then both -> new game
  hub.handleRaw(ca, JSON.stringify({ type: 'rematch' }));
  assert.equal(hub.rooms.get(a.code).status, 'finished');
  assert.equal(ca.last('presence').presence.rematch.A, true);
  hub.handleRaw(cb, JSON.stringify({ type: 'rematch' }));
  const fresh = ca.last('state');
  assert.equal(fresh.status, 'playing');
  assert.equal(fresh.view.over, false);
  assert.equal(fresh.view.ply, 0);
  assert.equal(fresh.view.colors.A, null);
  assert.equal(hub.rooms.get(a.code).version, 5);

  // Disconnect & reconnect keeps the seat and token
  hub.detach(cb);
  assert.equal(hub.presenceOf(hub.rooms.get(a.code)).B, false);
  const cb2 = fakeConn();
  assert.equal(hub.attach(cb2, b.token), true);
  assert.equal(cb2.last('welcome').seat, 'B');
  assert.equal(cb2.last('welcome').version, 5);
});

test('凭证失效、观战离开释放名额、持久化后可恢复', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luzhanqi-hub-'));
  const file = path.join(dir, 'rooms.json');
  const hub = new RoomHub({ dataFile: file });
  const a = hub.createRoom({ nickname: 'A' });
  const bad = fakeConn();
  assert.equal(hub.attach(bad, 'not-a-token'), false);
  assert.equal(bad.last('error').code, 'TOKEN_INVALID');
  const b = hub.joinRoom({ code: a.code });
  const s1 = hub.joinRoom({ code: a.code });
  const cs1 = fakeConn();
  assert.equal(hub.attach(cs1, s1.token), true);
  assert.equal(hub.rooms.get(a.code).spectators.size, 1);
  hub.detach(cs1);
  assert.equal(hub.rooms.get(a.code).spectators.size, 0);
  const s1Hash = crypto.createHash('sha256').update(String(s1.token)).digest('hex');
  assert.equal(hub.sessions.has(s1Hash), false);

  // A round-trip through persistence
  const hub2 = new RoomHub({ dataFile: file });
  assert.equal(hub2.rooms.size, 1);
  const ca2 = fakeConn();
  assert.equal(hub2.attach(ca2, a.token), true);
  assert.equal(ca2.last('welcome').seat, 'A');
  assert.equal(ca2.last('welcome').status, 'playing');
  assert.equal(ca2.last('welcome').version, 1);
  const cb2 = fakeConn();
  assert.equal(hub2.attach(cb2, b.token), true);
  assert.equal(cb2.last('welcome').seat, 'B');
  fs.rmSync(dir, { recursive: true, force: true });
});
