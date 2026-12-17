/**
 * 工兵司令团 · 军棋陆战棋翻棋规则引擎
 *
 * 纯函数、确定性、无 IO；动作：flip(index) / move(from, to)。
 * 规则采用经典翻棋：
 *  - 5×12 棋盘，10 个行营（安全，不可被吃）；大本营按普通点处理
 *  - 双方各 25 子洗匀扣放，先手首翻定色
 *  - 司令>军长>师长>旅长>团长>营长>连长>排长>工兵，同级同归于尽
 *  - 炸弹与任何棋子同归于尽（含军旗）；工兵挖雷存活；其他碰雷被吃
 *  - 军旗、地雷不可移动；任何棋子吃掉军旗即获胜
 *  - 公路/行营一步（行营可斜走）；铁路直线任意步；工兵铁路可拐弯
 *  - 吃对方军旗或对方无棋可走即获胜
 */

export const COLS = 5;
export const ROWS = 12;
export const CELLS = COLS * ROWS;

export const PIECE_KINDS = [
  { type: 'siling', label: '司令', rank: 9, count: 1 },
  { type: 'junzhang', label: '军长', rank: 8, count: 1 },
  { type: 'shizhang', label: '师长', rank: 7, count: 2 },
  { type: 'lvzhang', label: '旅长', rank: 6, count: 2 },
  { type: 'tuanzhang', label: '团长', rank: 5, count: 2 },
  { type: 'yingzhang', label: '营长', rank: 4, count: 2 },
  { type: 'lianzhang', label: '连长', rank: 3, count: 3 },
  { type: 'paizhang', label: '排长', rank: 2, count: 3 },
  { type: 'gongbing', label: '工兵', rank: 1, count: 3 },
  { type: 'dilei', label: '地雷', rank: 0, count: 3 },
  { type: 'zhadan', label: '炸弹', rank: 0, count: 2 },
  { type: 'junqi', label: '军旗', rank: 0, count: 1 },
];
export const PIECE_INFO = Object.fromEntries(PIECE_KINDS.map(k => [k.type, k]));

export function indexOf(row, col) { return row * COLS + col; }
export function rowOf(index) { return Math.floor(index / COLS); }
export function colOf(index) { return index % COLS; }

/** 行营：每半场 5 个，X 形分布 */
const CAMP_COORDS = [
  [2, 1], [2, 3], [3, 2], [4, 1], [4, 3],
  [7, 1], [7, 3], [8, 2], [9, 1], [9, 3],
];
export const CAMPS = new Set(CAMP_COORDS.map(([r, c]) => indexOf(r, c)));

/** 大本营：靠边第 1 行第 2、4 列（本作按普通点处理） */
export const HQ_COORDS = [[0, 1], [0, 3], [11, 1], [11, 3]];
export const HQS = new Set(HQ_COORDS.map(([r, c]) => indexOf(r, c)));

const RAIL_H_ROWS = new Set([1, 5, 6, 10]);
const RAIL_V_COLS = new Set([0, 4]);

/** 位于铁路上的点 */
export const RAIL_VERTICES = new Set();
for (let r = 1; r <= 10; r++) for (const c of [0, 4]) RAIL_VERTICES.add(indexOf(r, c));
for (const r of RAIL_H_ROWS) for (let c = 0; c < COLS; c++) RAIL_VERTICES.add(indexOf(r, c));

function railKey(a, b) { return a < b ? a + '-' + b : b + '-' + a; }
export const RAIL_EDGES = new Set();
export const RAIL_ADJ = Array.from({ length: CELLS }, () => []);
function addRail(a, b) {
  RAIL_EDGES.add(railKey(a, b));
  RAIL_ADJ[a].push(b);
  RAIL_ADJ[b].push(a);
}
// 横向铁路：第 2、6、7、11 行
for (const r of RAIL_H_ROWS) for (let c = 0; c + 1 < COLS; c++) addRail(indexOf(r, c), indexOf(r, c + 1));
// 纵向铁路：第 1、5 列贯通上下
for (const c of RAIL_V_COLS) for (let r = 1; r < 10; r++) addRail(indexOf(r, c), indexOf(r + 1, c));
// 前线铁路：中线第 3 列（0 基为第 2 列）
addRail(indexOf(5, 2), indexOf(6, 2));

export function isRailEdge(a, b) { return RAIL_EDGES.has(railKey(a, b)); }

/** 公路/行营通路（一步移动）；山界封住中线第 2、4 列 */
export const ROAD_ADJ = Array.from({ length: CELLS }, () => []);
function addRoad(a, b) {
  if (!ROAD_ADJ[a].includes(b)) ROAD_ADJ[a].push(b);
  if (!ROAD_ADJ[b].includes(a)) ROAD_ADJ[b].push(a);
}
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
  const a = indexOf(r, c);
  if (c + 1 < COLS) addRoad(a, indexOf(r, c + 1));
  if (r + 1 < ROWS) {
    const blocked = r === 5 && (c === 1 || c === 3);
    if (!blocked) addRoad(a, indexOf(r + 1, c));
  }
}
// 行营与周围 8 个点相连
for (const [r, c] of CAMP_COORDS) {
  const a = indexOf(r, c);
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const rr = r + dr;
    const cc = c + dc;
    if (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS) addRoad(a, indexOf(rr, cc));
  }
}

export function colorOfSide(state, side) {
  return side === 'player' ? state.playerColor : state.aiColor;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 新开一局：50 枚暗棋（双方各 25 子）随机放入除行营外的 50 个点 */
export function createGame(seed = (Date.now() >>> 0)) {
  const rand = mulberry32(seed);
  const placement = [];
  for (let i = 0; i < CELLS; i++) if (!CAMPS.has(i)) placement.push(i);

  const pieces = [];
  for (const kind of PIECE_KINDS) {
    for (let k = 0; k < kind.count; k++) {
      pieces.push({ type: kind.type, color: 'red' });
      pieces.push({ type: kind.type, color: 'black' });
    }
  }
  for (let i = pieces.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = pieces[i];
    pieces[i] = pieces[j];
    pieces[j] = tmp;
  }

  const board = new Array(CELLS).fill(null);
  placement.forEach((cell, i) => {
    const p = pieces[i];
    board[cell] = { type: p.type, color: p.color, revealed: false };
  });

  return {
    seed,
    board,
    turn: 'player',
    playerColor: null,
    aiColor: null,
    over: false,
    winner: null,
    ply: 0,
    events: [],
  };
}

/** 判定进攻方攻击防守方的结果：flag | attacker-wins | defender-wins | trade */
export function resolveCombat(attacker, defender) {
  if (defender.type === 'junqi') return { result: 'flag' };
  if (defender.type === 'dilei') {
    if (attacker.type === 'gongbing') return { result: 'attacker-wins' };
    if (attacker.type === 'zhadan') return { result: 'trade' };
    return { result: 'defender-wins' };
  }
  if (attacker.type === 'zhadan' || defender.type === 'zhadan') return { result: 'trade' };
  const a = PIECE_INFO[attacker.type].rank;
  const d = PIECE_INFO[defender.type].rank;
  if (a > d) return { result: 'attacker-wins' };
  if (a < d) return { result: 'defender-wins' };
  return { result: 'trade' };
}

function canEnter(state, from, to, targets) {
  const mover = state.board[from];
  const target = state.board[to];
  if (!target) { targets.add(to); return; }
  if (target.color === mover.color) return;
  if (CAMPS.has(to)) return; // 行营中的棋子不可被攻击
  targets.add(to);
}

/** 某枚已翻开棋子的一步可到达点（含吃子目标） */
export function legalTargets(state, from) {
  const p = state.board[from];
  if (!p || !p.revealed) return [];
  if (p.type === 'dilei' || p.type === 'junqi') return [];

  const targets = new Set();
  for (const to of ROAD_ADJ[from]) canEnter(state, from, to, targets);

  if (RAIL_VERTICES.has(from)) {
    if (p.type === 'gongbing') {
      // 工兵：沿铁路 BFS，可拐弯，不可穿过任何棋子
      const seen = new Set([from]);
      const queue = [from];
      while (queue.length) {
        const cur = queue.shift();
        for (const n of RAIL_ADJ[cur]) {
          if (seen.has(n)) continue;
          seen.add(n);
          const q = state.board[n];
          if (!q) { targets.add(n); queue.push(n); }
          else canEnter(state, from, n, targets);
        }
      }
    } else {
      // 其他棋子：沿铁路直线移动，任意格数，不能拐弯
      const r0 = rowOf(from);
      const c0 = colOf(from);
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        let r = r0 + dr;
        let c = c0 + dc;
        let prev = from;
        while (r >= 0 && r < ROWS && c >= 0 && c < COLS) {
          const n = indexOf(r, c);
          if (!isRailEdge(prev, n)) break;
          const q = state.board[n];
          if (!q) { targets.add(n); prev = n; r += dr; c += dc; continue; }
          canEnter(state, from, n, targets);
          break;
        }
      }
    }
  }

  return Array.from(targets).sort((a, b) => a - b);
}

/** 当前轮到 side 时的全部合法动作 */
export function legalActions(state, side) {
  if (state.over || state.turn !== side) return [];
  const actions = [];
  for (let i = 0; i < CELLS; i++) {
    const p = state.board[i];
    if (p && !p.revealed) actions.push({ type: 'flip', index: i });
  }
  if (state.playerColor !== null) {
    const color = colorOfSide(state, side);
    for (let i = 0; i < CELLS; i++) {
      const p = state.board[i];
      if (!p || !p.revealed || p.color !== color) continue;
      if (p.type === 'dilei' || p.type === 'junqi') continue;
      for (const to of legalTargets(state, i)) actions.push({ type: 'move', from: i, to });
    }
  }
  return actions;
}

/** bySide 一方是否存在能吃掉 target 上棋子的合法走法（只看已翻开的棋子） */
export function attackerCanCapture(state, target, bySide) {
  const defender = state.board[target];
  if (!defender) return false;
  const byColor = colorOfSide(state, bySide);
  if (byColor === null) return false;
  for (let i = 0; i < CELLS; i++) {
    const p = state.board[i];
    if (!p || !p.revealed || p.color !== byColor) continue;
    if (p.type === 'dilei' || p.type === 'junqi') continue;
    if (!legalTargets(state, i).includes(target)) continue;
    const res = resolveCombat(p, defender);
    if (res.result === 'attacker-wins' || res.result === 'trade' || res.result === 'flag') return true;
  }
  return false;
}

/** 执行动作，返回新状态；非法动作抛错 */
export function applyAction(state, action) {
  if (!state || state.over) throw new Error('对局已结束');
  const side = state.turn;
  const next = structuredClone(state);
  next.events = [];

  if (action && action.type === 'flip') {
    const i = action.index;
    const p = next.board[i];
    if (!Number.isInteger(i) || i < 0 || i >= CELLS || !p || p.revealed) throw new Error('无效的翻牌');
    p.revealed = true;
    if (next.playerColor === null) {
      next.playerColor = p.color;
      next.aiColor = p.color === 'red' ? 'black' : 'red';
    }
    next.events.push({ type: 'flip', side, index: i, piece: { type: p.type, color: p.color } });
    next.ply += 1;
    next.turn = side === 'player' ? 'ai' : 'player';
  } else if (action && action.type === 'move') {
    if (state.playerColor === null) throw new Error('尚未定色，只能翻牌');
    const from = action.from;
    const to = action.to;
    const myColor = colorOfSide(next, side);
    const mover = next.board[from];
    if (!mover || !mover.revealed || mover.color !== myColor) throw new Error('不是你的棋子');
    if (!legalTargets(next, from).includes(to)) throw new Error('无效的走棋');
    const defender = next.board[to];
    if (!defender) {
      next.board[to] = mover;
      next.board[from] = null;
      next.events.push({ type: 'move', side, from, to, attacker: { type: mover.type, color: mover.color }, defender: null, combat: 'move' });
    } else {
      const res = resolveCombat(mover, defender);
      const ev = {
        type: 'move', side, from, to,
        attacker: { type: mover.type, color: mover.color },
        defender: { type: defender.type, color: defender.color },
        combat: res.result,
      };
      if (res.result === 'flag') {
        next.board[from] = null;
        next.board[to] = mover.type === 'zhadan' ? null : mover;
        next.over = true;
        next.winner = side;
      } else if (res.result === 'attacker-wins') {
        next.board[to] = mover;
        next.board[from] = null;
      } else if (res.result === 'defender-wins') {
        next.board[from] = null;
      } else {
        next.board[from] = null;
        next.board[to] = null;
      }
      next.events.push(ev);
    }
    next.ply += 1;
    if (!next.over) next.turn = side === 'player' ? 'ai' : 'player';
  } else {
    throw new Error('未知动作');
  }

  if (!next.over && legalActions(next, next.turn).length === 0) {
    next.over = true;
    next.winner = next.turn === 'player' ? 'ai' : 'player';
    next.events.push({ type: 'no-moves', side: next.turn });
  }
  return next;
}
