// Authoritative room state for online play: 2 players (A starts) + up to 2 spectators.
// The full game state (including hidden piece identities) only lives on the server.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { GAMES, DEFAULT_GAME } from './games.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;
export const ROOM_TTL_MS = 30 * 60 * 1000;
const UNCONNECTED_SPECTATOR_TTL_MS = 2 * 60 * 1000;
export const MAX_SPECTATORS = 2;
const NICKNAME_MAX = 16;

export class HubError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function randomToken() {
  return crypto.randomBytes(24).toString('base64url');
}

function hashCode(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function newSeed() {
  return crypto.randomBytes(4).readUInt32BE(0);
}

function cleanNickname(raw, fallback) {
  let s = typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f]/g, '').trim() : '';
  if (!s) s = fallback;
  return Array.from(s).slice(0, NICKNAME_MAX).join('');
}

function sideOfSeat(seat) {
  return seat === 'A' ? 'player' : 'ai';
}

function seatOfSide(side) {
  return side === 'player' ? 'A' : 'B';
}

function rematchOf(room) {
  return { A: room.rematchVotes.has('A'), B: room.rematchVotes.has('B') };
}

/** Back-compat export used by older tests: public view of a Luzhanqi state. */
export function toPublicView(state) {
  return GAMES.luzhanqi.toView(state);
}

function sameAction(a, b) {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (a.type !== b.type) return false;
  if (a.type === 'place') return a.index === b.index;
  if (a.type === 'flip') return a.index === b.index;
  if (a.type === 'move') return a.from === b.from && a.to === b.to;
  return false;
}

export class RoomHub {
  constructor({ dataFile = null, ttlMs = ROOM_TTL_MS, unconnectedSpectatorTtlMs = UNCONNECTED_SPECTATOR_TTL_MS, onLog = null } = {}) {
    this.dataFile = dataFile || null;
    this.ttlMs = ttlMs;
    this.unconnectedSpectatorTtlMs = unconnectedSpectatorTtlMs;
    this.onLog = onLog || (() => {});
    this.rooms = new Map();
    this.sessions = new Map();
    this.load();
  }

  log(...args) {
    try { this.onLog(...args); } catch (_err) { /* ignore */ }
  }

  // ---------- persistence ----------
  load() {
    if (!this.dataFile || !fs.existsSync(this.dataFile)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.dataFile, 'utf8'));
      for (const saved of raw.rooms || []) {
        if (!saved || typeof saved.code !== 'string' || !saved.seats) continue;
        const room = {
          id: saved.id || crypto.randomBytes(6).toString('hex'),
          code: saved.code,
          createdAt: saved.createdAt || Date.now(),
          updatedAt: saved.updatedAt || Date.now(),
          status: saved.status || 'waiting',
          version: saved.version || 0,
          gameId: GAMES[saved.gameId] ? saved.gameId : DEFAULT_GAME,
          game: saved.game || null,
          seats: {},
          spectators: new Map(),
          connections: { A: null, B: null },
          rematchVotes: new Set(Array.isArray(saved.rematchVotes) ? saved.rematchVotes : []),
        };
        for (const seat of ['A', 'B']) {
          const s = saved.seats[seat];
          if (s && typeof s.tokenHash === 'string') {
            room.seats[seat] = { tokenHash: s.tokenHash, nickname: cleanNickname(s.nickname, seat === 'A' ? '房主' : '玩家B'), connected: false };
            this.sessions.set(s.tokenHash, { roomCode: room.code, role: 'player', seat });
          }
        }
        if (!room.seats.A) continue;
        this.rooms.set(room.code, room);
      }
      this.log('loaded rooms:', this.rooms.size);
    } catch (err) {
      this.log('load failed:', err && err.message ? err.message : String(err));
    }
  }

  persist() {
    if (!this.dataFile) return;
    try {
      const payload = {
        version: 1,
        savedAt: new Date().toISOString(),
        rooms: [...this.rooms.values()].map((r) => ({
          id: r.id,
          code: r.code,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
          status: r.status,
          version: r.version,
          gameId: r.gameId,
          game: r.game,
          rematchVotes: [...r.rematchVotes],
          seats: {
            A: r.seats.A ? { tokenHash: r.seats.A.tokenHash, nickname: r.seats.A.nickname } : null,
            B: r.seats.B ? { tokenHash: r.seats.B.tokenHash, nickname: r.seats.B.nickname } : null,
          },
        })),
      };
      fs.mkdirSync(path.dirname(this.dataFile), { recursive: true });
      const tmp = this.dataFile + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(payload));
      fs.renameSync(tmp, this.dataFile);
    } catch (err) {
      this.log('persist failed:', err && err.message ? err.message : String(err));
    }
  }

  // ---------- helpers ----------
  newCode() {
    for (let attempt = 0; attempt < 100; attempt++) {
      let code = '';
      for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
      if (!this.rooms.has(code)) return code;
    }
    throw new HubError('SERVER_BUSY', '无法分配房间码，请稍后重试');
  }

  presenceOf(room) {
    return {
      A: !!(room.seats.A && room.seats.A.connected),
      B: !!(room.seats.B && room.seats.B.connected),
      spectators: room.spectators.size,
      rematch: rematchOf(room),
    };
  }

  welcomeMessage(room, role, seat, nickname) {
    return {
      type: 'welcome',
      code: room.code,
      roomId: room.id,
      game: room.gameId,
      role,
      seat,
      status: room.status,
      version: room.version,
      view: room.game ? this.viewOf(room) : null,
      presence: this.presenceOf(room),
      rematch: rematchOf(room),
      you: { nickname },
    };
  }

  viewOf(room) {
    const adapter = GAMES[room.gameId] || GAMES[DEFAULT_GAME];
    return adapter.toView(room.game);
  }

  stateMessage(room) {
    return {
      type: 'state',
      game: room.gameId,
      status: room.status,
      version: room.version,
      view: room.game ? this.viewOf(room) : null,
      rematch: rematchOf(room),
    };
  }

  presenceMessage(room) {
    return {
      type: 'presence',
      status: room.status,
      version: room.version,
      presence: this.presenceOf(room),
      rematch: rematchOf(room),
    };
  }

  broadcast(room, payload, except = null) {
    for (const seat of ['A', 'B']) {
      const conn = room.connections[seat];
      if (conn && conn !== except) conn.send(payload);
    }
    for (const spec of room.spectators.values()) {
      if (spec.conn && spec.conn !== except) spec.conn.send(payload);
    }
  }

  broadcastState(room) {
    this.broadcast(room, this.stateMessage(room));
  }

  broadcastPresence(room, except = null) {
    this.broadcast(room, this.presenceMessage(room), except);
  }

  sendError(conn, code, message, extra = {}) {
    if (conn && conn.open) conn.send({ type: 'error', code, message, ...extra });
  }

  rejectConnection(conn, code, message) {
    this.sendError(conn, code, message);
    try { conn.close(4000 + (code === 'TOKEN_INVALID' ? 1 : 4), code); } catch (_err) { /* ignore */ }
  }

  // ---------- REST actions ----------
  createRoom({ nickname, game } = {}) {
    if (game !== undefined && game !== null && !GAMES[game]) throw new HubError('INVALID_GAME', '不支持的游戏类型');
    const gameId = game && GAMES[game] ? game : DEFAULT_GAME;
    const now = Date.now();
    const code = this.newCode();
    const token = randomToken();
    const tokenHash = hashCode(token);
    const nick = cleanNickname(nickname, '房主');
    const room = {
      id: crypto.randomBytes(6).toString('hex'),
      code,
      createdAt: now,
      updatedAt: now,
      status: 'waiting',
      version: 0,
      gameId,
      game: null,
      seats: { A: { tokenHash, nickname: nick, connected: false } },
      spectators: new Map(),
      connections: { A: null, B: null },
      rematchVotes: new Set(),
    };
    this.rooms.set(code, room);
    this.sessions.set(tokenHash, { roomCode: code, role: 'player', seat: 'A' });
    this.persist();
    return { roomId: room.id, code, seat: 'A', role: 'player', token, nickname: nick, status: room.status, game: gameId };
  }

  joinRoom({ code, nickname } = {}) {
    const c = String(code || '').trim().toUpperCase();
    const room = this.rooms.get(c);
    if (!room) throw new HubError('ROOM_NOT_FOUND', '房间不存在或已过期');
    const now = Date.now();
    if (!room.seats.B) {
      // Second player joins -> start the game at once.
      const token = randomToken();
      const tokenHash = hashCode(token);
      const nick = cleanNickname(nickname, '玩家B');
      room.seats.B = { tokenHash, nickname: nick, connected: false };
      room.game = (GAMES[room.gameId] || GAMES[DEFAULT_GAME]).createGame(newSeed());
      room.status = 'playing';
      room.version += 1;
      room.rematchVotes.clear();
      room.updatedAt = now;
      this.sessions.set(tokenHash, { roomCode: c, role: 'player', seat: 'B' });
      this.persist();
      this.broadcastState(room);
      this.broadcastPresence(room);
      return { roomId: room.id, code: c, seat: 'B', role: 'player', token, nickname: nick, status: room.status, game: room.gameId };
    }
    // Both seats taken -> spectator if a slot is free.
    if (room.spectators.size >= MAX_SPECTATORS) throw new HubError('ROOM_FULL', '房间已满（2 人下棋 + 2 人观战）');
    const token = randomToken();
    const tokenHash = hashCode(token);
    const id = crypto.randomBytes(6).toString('hex');
    const nick = cleanNickname(nickname, '观战者' + (room.spectators.size + 1));
    room.spectators.set(id, { tokenHash, nickname: nick, connected: false, conn: null, createdAt: now });
    this.sessions.set(tokenHash, { roomCode: c, role: 'spectator', spectatorId: id });
    room.updatedAt = now;
    this.persist();
    this.broadcastPresence(room);
    return { roomId: room.id, code: c, seat: null, role: 'spectator', token, nickname: nick, status: room.status, game: room.gameId };
  }

  // ---------- WebSocket authentication ----------
  attach(conn, token) {
    if (typeof token !== 'string' || !token) {
      this.rejectConnection(conn, 'TOKEN_INVALID', '缺少玩家凭证');
      return false;
    }
    const hash = hashCode(token);
    const session = this.sessions.get(hash);
    if (!session) {
      this.rejectConnection(conn, 'TOKEN_INVALID', '玩家凭证无效');
      return false;
    }
    const room = this.rooms.get(session.roomCode);
    if (!room) {
      this.sessions.delete(hash);
      this.rejectConnection(conn, 'ROOM_NOT_FOUND', '房间不存在或已过期');
      return false;
    }
    if (session.role === 'player') {
      const seat = session.seat;
      const info = room.seats[seat];
      if (!info || info.tokenHash !== hash) {
        this.rejectConnection(conn, 'TOKEN_INVALID', '玩家凭证无效');
        return false;
      }
      const old = room.connections[seat];
      if (old && old !== conn) {
        old.binding = null;
        this.sendError(old, 'REPLACED', '已在其他窗口登录此座位');
        try { old.close(4001, 'replaced'); } catch (_err) { /* ignore */ }
      }
      conn.binding = { roomCode: room.code, role: 'player', seat };
      room.connections[seat] = conn;
      info.connected = true;
      room.updatedAt = Date.now();
      conn.send(this.welcomeMessage(room, 'player', seat, info.nickname));
      this.broadcastPresence(room, conn);
      return true;
    }
    const spec = room.spectators.get(session.spectatorId);
    if (!spec) {
      this.sessions.delete(hash);
      this.rejectConnection(conn, 'TOKEN_INVALID', '观战凭证已失效');
      return false;
    }
    const old = spec.conn;
    if (old && old !== conn) {
      old.binding = null;
      this.sendError(old, 'REPLACED', '已在其他窗口登录此观战席');
      try { old.close(4001, 'replaced'); } catch (_err) { /* ignore */ }
    }
    conn.binding = { roomCode: room.code, role: 'spectator', spectatorId: session.spectatorId };
    spec.conn = conn;
    spec.connected = true;
    room.updatedAt = Date.now();
    conn.send(this.welcomeMessage(room, 'spectator', null, spec.nickname));
    this.broadcastPresence(room, conn);
    return true;
  }

  detach(conn) {
    const binding = conn && conn.binding;
    if (!binding) return;
    conn.binding = null;
    const room = this.rooms.get(binding.roomCode);
    if (!room) return;
    if (binding.role === 'player') {
      const seat = binding.seat;
      if (room.connections[seat] === conn) {
        room.connections[seat] = null;
        if (room.seats[seat]) room.seats[seat].connected = false;
        room.updatedAt = Date.now();
        this.broadcastPresence(room);
      }
      return;
    }
    const spec = room.spectators.get(binding.spectatorId);
    if (spec && spec.conn === conn) {
      room.spectators.delete(binding.spectatorId);
      this.sessions.delete(spec.tokenHash);
      room.updatedAt = Date.now();
      this.broadcastPresence(room);
    }
  }

  // ---------- WebSocket messages ----------
  handleRaw(conn, raw) {
    if (typeof raw !== 'string') return;
    if (raw.length > 128 * 1024) {
      try { conn.close(1009, 'message too big'); } catch (_err) { /* ignore */ }
      return;
    }
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch (_err) {
      this.sendError(conn, 'BAD_JSON', '消息不是有效的 JSON');
      return;
    }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
      this.sendError(conn, 'BAD_MESSAGE', '消息格式错误');
      return;
    }
    if (!conn.binding) {
      if (msg.type === 'auth' && typeof msg.token === 'string') {
        this.attach(conn, msg.token);
      } else {
        conn.send({ type: 'error', code: 'AUTH_REQUIRED', message: '请先认证' });
        try { conn.close(4001, 'auth required'); } catch (_err) { /* ignore */ }
      }
      return;
    }
    this.handleMessage(conn, msg);
  }

  handleMessage(conn, msg) {
    if (msg.type === 'ping') {
      conn.send({ type: 'pong' });
      return;
    }
    const binding = conn.binding;
    const room = this.rooms.get(binding.roomCode);
    if (!room) {
      this.sendError(conn, 'ROOM_NOT_FOUND', '房间不存在或已过期');
      return;
    }
    if (msg.type === 'action') {
      this.onAction(conn, room, msg);
      return;
    }
    if (msg.type === 'resign') {
      this.onResign(conn, room);
      return;
    }
    if (msg.type === 'rematch') {
      this.onRematch(conn, room);
      return;
    }
    this.sendError(conn, 'UNKNOWN_TYPE', '未知的消息类型');
  }

  onAction(conn, room, msg) {
    const binding = conn.binding;
    const reqId = typeof msg.reqId === 'string' ? msg.reqId : undefined;
    const fail = (code, message, extra = {}) => this.sendError(conn, code, message, { ...(reqId ? { reqId } : {}), ...extra });
    if (binding.role !== 'player') {
      fail('READ_ONLY', '观战者不能走棋');
      return;
    }
    if (room.status !== 'playing' || !room.game || room.game.over) {
      fail('ROOM_FINISHED', '对局已结束');
      return;
    }
    if (msg.expectedVersion !== room.version) {
      fail('STALE_VERSION', '版本已过期，已同步最新局面', { version: room.version });
      conn.send(this.stateMessage(room));
      return;
    }
    const side = sideOfSeat(binding.seat);
    if (room.game.turn !== side) {
      fail('NOT_YOUR_TURN', '还没轮到你');
      return;
    }
    const action = msg.action;
    const adapter = GAMES[room.gameId] || GAMES[DEFAULT_GAME];
    const legal = adapter.legalActions(room.game, side);
    if (!legal.some((a) => sameAction(a, action))) {
      fail('ILLEGAL_ACTION', '这个动作不合法');
      return;
    }
    let next;
    try {
      next = adapter.applyAction(room.game, action);
    } catch (_err) {
      fail('ILLEGAL_ACTION', '这个动作不合法');
      return;
    }
    room.game = next;
    room.version += 1;
    room.updatedAt = Date.now();
    if (room.game.over) room.status = 'finished';
    this.persist();
    this.broadcastState(room);
    if (room.game.over) this.broadcastPresence(room);
  }

  onResign(conn, room) {
    const binding = conn.binding;
    if (binding.role !== 'player') {
      this.sendError(conn, 'READ_ONLY', '观战者不能操作');
      return;
    }
    if (room.status !== 'playing' || !room.game || room.game.over) return;
    room.game.over = true;
    room.game.winner = binding.seat === 'A' ? 'ai' : 'player';
    room.game.events = [];
    room.status = 'finished';
    room.version += 1;
    room.updatedAt = Date.now();
    this.persist();
    this.broadcastState(room);
    this.broadcastPresence(room);
  }

  onRematch(conn, room) {
    const binding = conn.binding;
    if (binding.role !== 'player') {
      this.sendError(conn, 'READ_ONLY', '观战者不能操作');
      return;
    }
    if (room.status !== 'finished' || !room.game) return;
    room.rematchVotes.add(binding.seat);
    if (room.seats.A && room.seats.B && room.rematchVotes.has('A') && room.rematchVotes.has('B')) {
      room.game = (GAMES[room.gameId] || GAMES[DEFAULT_GAME]).createGame(newSeed());
      room.status = 'playing';
      room.version += 1;
      room.rematchVotes.clear();
      room.updatedAt = Date.now();
      this.persist();
      this.broadcastState(room);
      this.broadcastPresence(room);
      return;
    }
    room.updatedAt = Date.now();
    this.persist();
    this.broadcastPresence(room);
  }

  // ---------- maintenance ----------
  removeRoom(room) {
    for (const seat of ['A', 'B']) {
      const conn = room.connections[seat];
      const info = room.seats[seat];
      if (info) this.sessions.delete(info.tokenHash);
      if (conn) {
        conn.binding = null;
        this.sendError(conn, 'ROOM_EXPIRED', '房间已过期');
        try { conn.close(4004, 'room expired'); } catch (_err) { /* ignore */ }
      }
    }
    for (const spec of room.spectators.values()) {
      this.sessions.delete(spec.tokenHash);
      if (spec.conn) {
        spec.conn.binding = null;
        this.sendError(spec.conn, 'ROOM_EXPIRED', '房间已过期');
        try { spec.conn.close(4004, 'room expired'); } catch (_err) { /* ignore */ }
      }
    }
    room.spectators.clear();
    room.connections = { A: null, B: null };
    this.rooms.delete(room.code);
  }

  cleanup() {
    const now = Date.now();
    let changed = false;
    for (const room of [...this.rooms.values()]) {
      for (const [id, spec] of [...room.spectators]) {
        if (!spec.connected && now - (spec.createdAt || 0) > this.unconnectedSpectatorTtlMs) {
          room.spectators.delete(id);
          this.sessions.delete(spec.tokenHash);
          changed = true;
        }
      }
      const anyPlayerConnected = !!(room.seats.A && room.seats.A.connected) || !!(room.seats.B && room.seats.B.connected);
      const stale = now - room.updatedAt > this.ttlMs;
      if (stale && (!anyPlayerConnected || room.status !== 'playing')) {
        this.removeRoom(room);
        changed = true;
      }
    }
    if (changed) this.persist();
    return changed;
  }
}
