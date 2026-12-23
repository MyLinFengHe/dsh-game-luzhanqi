/* 联机客户端：创建/加入房间、WebSocket 连接、自动重连。
 * 本模块全部是浏览器端代码；权威对局状态只保存在联机服务器上。
 */

const ONLINE_SESSION_KEY = 'gbs.online.v1';
const ONLINE_SERVER_KEY = 'gbs.online.serverUrl.v1';
// 默认联机服务器：阿里云 ECS 47.86.42.152 的 80 端口（Docker 映射到容器 8080）；可在联机大厅修改。
const DEFAULT_ONLINE_SERVER = 'ws://47.86.42.152';

/** 把用户填写的 ws://host[:port] / http://host[:port] 规整成 HTTP 与 WebSocket 地址。 */
function onlineUrls(input) {
  let s = String(input == null ? '' : input).trim() || DEFAULT_ONLINE_SERVER;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'ws://' + s;
  let u;
  try { u = new URL(s); } catch (_err) { return null; }
  if (!['http:', 'https:', 'ws:', 'wss:'].includes(u.protocol)) return null;
  if (!u.host) return null;
  const secure = u.protocol === 'wss:' || u.protocol === 'https:';
  return {
    httpBase: (secure ? 'https' : 'http') + '://' + u.host,
    wsUrl: (secure ? 'wss' : 'ws') + '://' + u.host + '/ws',
    secure,
  };
}

function loadOnlineServerUrl() {
  try { return window.localStorage.getItem(ONLINE_SERVER_KEY) || DEFAULT_ONLINE_SERVER; } catch (_err) { return DEFAULT_ONLINE_SERVER; }
}

function saveOnlineServerUrl(url) {
  try { window.localStorage.setItem(ONLINE_SERVER_KEY, String(url || DEFAULT_ONLINE_SERVER).trim() || DEFAULT_ONLINE_SERVER); } catch (_err) { /* ignore */ }
}

function normalizeOnlineRoom(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const role = raw.role === 'spectator' ? 'spectator' : (raw.role === 'player' ? 'player' : null);
  if (!role) return null;
  const seat = role === 'player' ? (raw.seat === 'A' || raw.seat === 'B' ? raw.seat : null) : null;
  if (role === 'player' && !seat) return null;
  if (typeof raw.serverUrl !== 'string' || typeof raw.code !== 'string' || typeof raw.token !== 'string') return null;
  if (!raw.serverUrl || !raw.code || !raw.token) return null;
  return {
    serverUrl: raw.serverUrl,
    roomId: typeof raw.roomId === 'string' ? raw.roomId : '',
    code: raw.code,
    game: typeof raw.game === 'string' && raw.game ? raw.game : 'luzhanqi',
    role,
    seat,
    token: raw.token,
    nickname: typeof raw.nickname === 'string' ? raw.nickname : '',
  };
}

function loadSavedOnlineSession() {
  try {
    const raw = window.localStorage.getItem(ONLINE_SESSION_KEY);
    if (!raw) return null;
    return normalizeOnlineRoom(JSON.parse(raw));
  } catch (_err) { return null; }
}

function saveOnlineSession(room) {
  try {
    const clean = normalizeOnlineRoom(room);
    if (clean) window.localStorage.setItem(ONLINE_SESSION_KEY, JSON.stringify(clean));
    else window.localStorage.removeItem(ONLINE_SESSION_KEY);
  } catch (_err) { /* ignore */ }
}

function clearOnlineSession() {
  try { window.localStorage.removeItem(ONLINE_SESSION_KEY); } catch (_err) { /* ignore */ }
}

async function onlinePostJson(url, body) {
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
  } catch (_err) {
    throw new Error('无法连接联机服务器（请检查服务器地址、网络或防火墙端口）');
  }
  let data = null;
  try { data = await res.json(); } catch (_err) { /* ignore */ }
  if (!res.ok) {
    const err = new Error((data && data.error && data.error.message) || ('联机服务器返回 HTTP ' + res.status));
    err.code = data && data.error && data.error.code;
    throw err;
  }
  if (!data || typeof data !== 'object') throw new Error('联机服务器返回了无法识别的数据');
  return data;
}

class OnlineClient {
  constructor(onEvent) {
    this.onEvent = typeof onEvent === 'function' ? onEvent : () => {};
    this.room = null;
    this.ws = null;
    this.version = 0;
    this.authenticated = false;
    this.leaving = false;
    this.reconnectAttempt = 0;
    this.reconnectTimer = null;
    this.reqSeq = 1;
  }

  emit(evt) {
    try { this.onEvent(evt); } catch (_err) { /* ignore */ }
  }

  async createRoom(serverInput, nickname, game) {
    const urls = onlineUrls(serverInput);
    if (!urls) throw new Error('联机服务器地址格式不正确');
    const gameId = typeof game === 'string' && game ? game : 'luzhanqi';
    const data = await onlinePostJson(urls.httpBase + '/api/rooms', { nickname: nickname || '', game: gameId });
    const room = normalizeOnlineRoom({
      serverUrl: String(serverInput == null ? '' : serverInput).trim() || DEFAULT_ONLINE_SERVER,
      roomId: data.roomId, code: data.code, game: data.game || gameId, role: data.role, seat: data.seat, token: data.token, nickname: data.nickname,
    });
    if (!room) throw new Error('创建房间的返回数据不完整');
    this.startRoom(room);
    return room;
  }

  async joinRoom(serverInput, code, nickname) {
    const urls = onlineUrls(serverInput);
    if (!urls) throw new Error('联机服务器地址格式不正确');
    const normalized = String(code == null ? '' : code).trim().toUpperCase();
    if (!normalized) throw new Error('请输入房间码');
    const data = await onlinePostJson(urls.httpBase + '/api/rooms/join', { code: normalized, nickname: nickname || '' });
    const room = normalizeOnlineRoom({
      serverUrl: String(serverInput == null ? '' : serverInput).trim() || DEFAULT_ONLINE_SERVER,
      roomId: data.roomId, code: data.code, game: data.game || 'luzhanqi', role: data.role, seat: data.seat, token: data.token, nickname: data.nickname,
    });
    if (!room) throw new Error('加入房间的返回数据不完整');
    this.startRoom(room);
    return room;
  }

  /** 用本机保存的房间凭证重新连接（刷新页面后也适用）。 */
  resumeSaved() {
    const saved = loadSavedOnlineSession();
    if (!saved) return null;
    this.startRoom(saved);
    return saved;
  }

  startRoom(room) {
    this.stopSocket();
    this.room = normalizeOnlineRoom(room);
    this.leaving = false;
    this.reconnectAttempt = 0;
    this.authenticated = false;
    this.version = 0;
    this.reqSeq = 1;
    if (!this.room) return;
    saveOnlineSession(this.room);
    this.emit({ type: 'connection', status: 'connecting' });
    this.openSocket();
  }

  openSocket() {
    if (!this.room || this.leaving) return;
    const urls = onlineUrls(this.room.serverUrl);
    if (!urls) {
      this.emit({ type: 'error', code: 'BAD_SERVER_URL', message: '联机服务器地址格式不正确' });
      return;
    }
    let ws;
    try {
      ws = new WebSocket(urls.wsUrl);
    } catch (_err) {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    this.authenticated = false;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      try { ws.send(JSON.stringify({ type: 'auth', token: this.room.token })); } catch (_err) { /* close handler reconnects */ }
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      let msg;
      try { msg = JSON.parse(String(ev.data)); } catch (_err) { return; }
      if (msg && typeof msg === 'object') this.handleMessage(msg);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.authenticated = false;
      if (!this.leaving) this.scheduleReconnect();
    };
    ws.onerror = () => { /* onclose follows */ };
  }

  stopSocket() {
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    const ws = this.ws;
    this.ws = null;
    this.authenticated = false;
    if (ws) {
      try {
        ws.onopen = null; ws.onmessage = null; ws.onclose = null; ws.onerror = null;
        ws.close(1000, 'leave');
      } catch (_err) { /* ignore */ }
    }
  }

  handleMessage(msg) {
    if (msg.type === 'welcome') {
      this.authenticated = true;
      this.reconnectAttempt = 0;
      if (typeof msg.version === 'number') this.version = msg.version;
      this.emit(msg);
      this.emit({ type: 'connection', status: 'open' });
      return;
    }
    if (msg.type === 'state') {
      if (typeof msg.version === 'number') this.version = msg.version;
      this.emit(msg);
      return;
    }
    if (msg.type === 'error' && ['TOKEN_INVALID', 'ROOM_NOT_FOUND', 'REPLACED', 'ROOM_EXPIRED', 'SPECTATOR_GONE'].includes(msg.code)) {
      this.leaving = true;
      this.emit(msg);
      this.emit({ type: 'connection', status: 'closed' });
      return;
    }
    this.emit(msg);
  }

  scheduleReconnect() {
    if (this.leaving || !this.room) return;
    if (this.reconnectTimer) return;
    const delay = Math.min(15000, 1000 * Math.pow(2, Math.min(this.reconnectAttempt, 4)));
    this.reconnectAttempt += 1;
    this.emit({ type: 'connection', status: 'reconnecting', delay });
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.leaving && this.room) this.openSocket();
    }, delay);
  }

  send(msg) {
    if (!this.ws || this.ws.readyState !== 1 || !this.authenticated) {
      this.emit({ type: 'error', code: 'NOT_CONNECTED', message: '尚未连接到联机服务器' });
      return false;
    }
    try {
      this.ws.send(JSON.stringify(msg));
      return true;
    } catch (_err) {
      this.emit({ type: 'error', code: 'SEND_FAILED', message: '发送失败，请检查网络连接' });
      return false;
    }
  }

  action(action) {
    return this.send({ type: 'action', reqId: 'c' + (this.reqSeq++), expectedVersion: this.version, action });
  }

  resign() {
    return this.send({ type: 'resign' });
  }

  rematch() {
    return this.send({ type: 'rematch' });
  }

  leave() {
    this.leaving = true;
    this.stopSocket();
    this.room = null;
    this.version = 0;
    clearOnlineSession();
    this.emit({ type: 'connection', status: 'closed' });
  }
}

function emptyOnlineState() {
  return {
    room: null,
    connection: 'idle',
    status: null,
    version: 0,
    view: null,
    presence: { A: false, B: false, spectators: 0, rematch: { A: false, B: false } },
    rematch: { A: false, B: false },
    error: '',
  };
}

function reduceOnlineEvent(prev, evt) {
  if (!evt || typeof evt !== 'object') return prev;
  switch (evt.type) {
    case 'connection': {
      const next = { ...prev, connection: evt.status || prev.connection };
      if (evt.status === 'reconnecting') next.error = '';
      return next;
    }
    case 'welcome': {
      const room = prev.room && typeof evt.game === 'string' && evt.game && prev.room.game !== evt.game
        ? { ...prev.room, game: evt.game } : prev.room;
      return {
        ...prev,
        room,
        connection: 'open',
        error: '',
        status: (typeof evt.status === 'string' ? evt.status : prev.status) || prev.status,
        version: typeof evt.version === 'number' ? evt.version : prev.version,
        view: evt.view === undefined ? prev.view : evt.view,
        presence: evt.presence && typeof evt.presence === 'object' ? evt.presence : prev.presence,
        rematch: evt.rematch && typeof evt.rematch === 'object' ? evt.rematch : prev.rematch,
      };
    }
    case 'state': {
      const room = prev.room && typeof evt.game === 'string' && evt.game && prev.room.game !== evt.game
        ? { ...prev.room, game: evt.game } : prev.room;
      return {
        ...prev,
        room,
        status: (typeof evt.status === 'string' ? evt.status : prev.status) || prev.status,
        version: typeof evt.version === 'number' ? evt.version : prev.version,
        view: evt.view === undefined ? prev.view : evt.view,
        rematch: evt.rematch && typeof evt.rematch === 'object' ? evt.rematch : prev.rematch,
      };
    }
    case 'presence':
      return {
        ...prev,
        presence: evt.presence && typeof evt.presence === 'object' ? evt.presence : prev.presence,
        rematch: evt.rematch && typeof evt.rematch === 'object' ? evt.rematch : prev.rematch,
        status: (typeof evt.status === 'string' ? evt.status : prev.status) || prev.status,
      };
    case 'error':
      return { ...prev, error: (evt.message || evt.code || '联机服务出错') };
    default:
      return prev;
  }
}

/** 把服务器公开视图（服务器座位 A/B）映射成 UI 现有使用的本地视角（left=我，right=对手）。 */
function mapOnlineView(view, room) {
  const seat = room && room.role === 'player' ? room.seat : null;
  const isPlayer = !!seat;
  const sideOfSeat = (s) => (s === 'A' ? 'player' : 'ai');
  const mySide = isPlayer ? 'player' : 'ai';
  const otherSide = 'other';
  const localForEventSide = (evSide) => {
    const actorSeat = evSide === 'player' ? 'A' : 'B';
    if (!isPlayer) return evSide; // spectators: keep A=player, B=ai for a neutral read
    return actorSeat === seat ? 'player' : 'ai';
  };
  const board = (view.board || []).map((p) => {
    if (!p) return null;
    if (p.revealed) return { type: p.type, color: p.color, revealed: true };
    return { revealed: false };
  });
  const events = (view.events || []).map((ev) => ({ ...ev, side: localForEventSide(ev.side) }));
  const myColor = isPlayer ? ((view.colors && view.colors[seat]) || null) : ((view.colors && view.colors.A) || null);
  const otherColor = isPlayer ? ((view.colors && view.colors[seat === 'A' ? 'B' : 'A']) || null) : ((view.colors && view.colors.B) || null);
  let turn;
  if (!isPlayer) turn = 'ai'; // spectators can never click
  else turn = view.turnSeat === seat ? 'player' : 'ai';
  let winner = null;
  if (isPlayer && view.winner) winner = view.winner === seat ? 'player' : 'ai';
  else if (!isPlayer && view.winner) winner = view.winner === 'A' ? 'player' : 'ai';
  return {
    board,
    turn,
    playerColor: myColor,
    aiColor: otherColor,
    over: !!view.over,
    winner,
    ply: view.ply || 0,
    events,
    // flags used by the UI for clarity
    _online: true,
    _myColor: isPlayer ? myColor : null,
  };
}

/** 联机事件的一条中文描述（用于“上一步”和状态栏）。 */
function describeOnlineEvent(view, ev, mySeat) {
  if (!view || !ev) return '';
  const seatName = (seat) => {
    if (mySeat) return seat === mySeat ? '你' : '对手';
    return seat === 'A' ? '玩家A' : '玩家B';
  };
  if (ev.type === 'flip') {
    const actor = ev.side === 'player' ? 'A' : 'B';
    const color = ev.piece && ev.piece.color === 'red' ? '红方' : '黑方';
    const text = seatName(actor) + '翻开了' + color + '「' + pieceLabel(ev.piece && ev.piece.type) + '」';
    if (view.ply === 1) return text + (mySeat === actor ? ('，你的阵营是' + color) : ('，' + (mySeat ? '对手' : seatName(actor)) + '的阵营是' + color));
    return text;
  }
  if (ev.type === 'move') {
    const actor = ev.side === 'player' ? 'A' : 'B';
    const who = seatName(actor);
    const a = pieceLabel(ev.attacker && ev.attacker.type);
    if (!ev.defender) return who + '的「' + a + '」走了一步';
    const dSeat = ev.defender.color === (view.colors && view.colors.A) ? 'A' : 'B';
    const dWho = seatName(dSeat);
    const d = pieceLabel(ev.defender.type);
    if (ev.combat === 'attacker-wins') return who + '的「' + a + '」吃掉了' + dWho + '的「' + d + '」';
    if (ev.combat === 'defender-wins') return who + '的「' + a + '」撞上' + dWho + '的「' + d + '」，被吃掉了';
    if (ev.combat === 'trade') return who + '的「' + a + '」与' + dWho + '的「' + d + '」同归于尽';
    if (ev.combat === 'flag') return who + '的「' + a + '」夺得' + dWho + '的军旗！';
    return who + '的「' + a + '」移动了';
  }
  return '';
}
