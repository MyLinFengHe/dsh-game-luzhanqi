/* 中国象棋规则引擎 + 启发式 AI（供客户端单机与联机服务器共用）
 * 坐标：9 列 × 10 行；行 r=0 在顶部（黑方底线），r=9 在底部（红方底线）；红方先行（座位 A）。
 * state.turn: 'player' = 红方（A），'ai' = 黑方（B）。
 */

const XQ_ROWS = 10;
const XQ_COLS = 9;
const XQ_CELLS = 90;

const XQ_CHARS = {
  red: { K: '帅', A: '仕', B: '相', N: '马', R: '车', C: '炮', P: '兵' },
  black: { K: '将', A: '士', B: '象', N: '马', R: '车', C: '炮', P: '卒' },
};
const XQ_VALUE = { K: 1000, R: 9, C: 4.5, N: 4, B: 2.2, A: 2, P: 1 };

const XQ_RULES = [
  '棋盘 9 列 × 10 行，中间是楚河汉界；上方黑方（座位 B），下方红方（座位 A）。红方先手。',
  '帅/将：只能在九宫内横竖走一格，且不能与对方将帅在同一直线上无遮挡地照面。士/仕：九宫内斜走一格。',
  '相/象：走“田”字（斜走两格），象眼被占不能走，且不能过河。马：走“日”字，马腿被占不能走。',
  '车：横竖任意格，不能穿过棋子。炮：走法与车同（不能穿子）；吃子时必须隔一个棋子（炮架）再吃。',
  '兵/卒：过河前只能向前一格；过河后还可向左或右横走一格，不能后退。',
  '走子后不能让己方帅/将被攻击（包括将帅照面）；被将军时必须应将。吃掉对方将帅或对方无合法着法即胜，否则和棋。',
];

function xqIndex(r, c) { return r * XQ_COLS + c; }
function xqRow(i) { return Math.floor(i / XQ_COLS); }
function xqCol(i) { return i % XQ_COLS; }
function xqOther(color) { return color === 'red' ? 'black' : 'red'; }
function xqInBoard(r, c) { return r >= 0 && r < XQ_ROWS && c >= 0 && c < XQ_COLS; }
function xqInPalace(color, r, c) {
  if (c < 3 || c > 5) return false;
  return color === 'red' ? (r >= 7 && r <= 9) : (r >= 0 && r <= 2);
}

function createXiangqiGame() {
  const board = new Array(XQ_CELLS).fill(null);
  const back = ['R', 'N', 'B', 'A', 'K', 'A', 'B', 'N', 'R'];
  for (let c = 0; c < 9; c++) {
    board[xqIndex(0, c)] = { type: back[c], color: 'black' };
    board[xqIndex(9, c)] = { type: back[c], color: 'red' };
  }
  board[xqIndex(2, 1)] = { type: 'C', color: 'black' };
  board[xqIndex(2, 7)] = { type: 'C', color: 'black' };
  board[xqIndex(7, 1)] = { type: 'C', color: 'red' };
  board[xqIndex(7, 7)] = { type: 'C', color: 'red' };
  for (const c of [0, 2, 4, 6, 8]) {
    board[xqIndex(3, c)] = { type: 'P', color: 'black' };
    board[xqIndex(6, c)] = { type: 'P', color: 'red' };
  }
  return {
    game: 'xiangqi',
    board,
    turn: 'player',
    playerColor: 'red',
    aiColor: 'black',
    over: false,
    winner: null,
    ply: 0,
    events: [],
  };
}

function xqFindGeneral(board, color) {
  for (let i = 0; i < XQ_CELLS; i++) {
    const p = board[i];
    if (p && p.color === color && p.type === 'K') return i;
  }
  return -1;
}

/** Pseudo-legal moves for one color (ignores self-check). */
function xqPseudoMoves(board, color) {
  const actions = [];
  const enemy = xqOther(color);
  const add = (from, to) => {
    if (!xqInBoard(Math.floor(to / XQ_COLS), to % XQ_COLS)) return;
    const target = board[to];
    if (target && target.color === color) return;
    actions.push({ type: 'move', from, to });
  };
  for (let i = 0; i < XQ_CELLS; i++) {
    const p = board[i];
    if (!p || p.color !== color) continue;
    const r = xqRow(i);
    const c = xqCol(i);
    if (p.type === 'R' || p.type === 'C') {
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        let rr = r + dr;
        let cc = c + dc;
        let screen = false;
        while (xqInBoard(rr, cc)) {
          const j = xqIndex(rr, cc);
          const q = board[j];
          if (p.type === 'R') {
            if (!q) actions.push({ type: 'move', from: i, to: j });
            else {
              if (q.color !== color) actions.push({ type: 'move', from: i, to: j });
              break;
            }
          } else {
            if (!screen) {
              if (!q) actions.push({ type: 'move', from: i, to: j });
              else if (q.color !== color) { screen = true; }
              else if (q.color === color) { screen = true; }
            } else {
              if (q) {
                if (q.color !== color) actions.push({ type: 'move', from: i, to: j });
                break;
              }
            }
          }
          rr += dr;
          cc += dc;
        }
      }
    } else if (p.type === 'N') {
      for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
        const legR = r + (Math.abs(dr) === 2 ? dr / 2 : 0);
        const legC = c + (Math.abs(dc) === 2 ? dc / 2 : 0);
        if (board[xqIndex(legR, legC)]) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (xqInBoard(nr, nc)) add(i, xqIndex(nr, nc));
      }
    } else if (p.type === 'B') {
      for (const [dr, dc] of [[-2, -2], [-2, 2], [2, -2], [2, 2]]) {
        const nr = r + dr;
        const nc = c + dc;
        if (!xqInBoard(nr, nc)) continue;
        if (board[xqIndex(r + dr / 2, c + dc / 2)]) continue;
        if (color === 'red' && nr < 5) continue; // elephants stay on own side
        if (color === 'black' && nr > 4) continue;
        add(i, xqIndex(nr, nc));
      }
    } else if (p.type === 'A') {
      for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        const nr = r + dr;
        const nc = c + dc;
        if (xqInPalace(color, nr, nc)) add(i, xqIndex(nr, nc));
      }
    } else if (p.type === 'K') {
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nr = r + dr;
        const nc = c + dc;
        if (xqInPalace(color, nr, nc)) add(i, xqIndex(nr, nc));
      }
    } else if (p.type === 'P') {
      const fr = color === 'red' ? -1 : 1;
      const crossed = color === 'red' ? r <= 4 : r >= 5;
      for (const [dr, dc] of [[fr, 0], [0, -1], [0, 1]]) {
        if (dc !== 0 && !crossed) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (xqInBoard(nr, nc)) add(i, xqIndex(nr, nc));
      }
    }
    void enemy;
  }
  return actions;
}

function xqIsInCheck(board, color) {
  const king = xqFindGeneral(board, color);
  if (king < 0) return true;
  const kr = xqRow(king);
  const kc = xqCol(king);
  const opp = xqPseudoMoves(board, xqOther(color));
  for (const m of opp) if (m.to === king) return true;
  // 将帅照面：同一列且中间无棋子，也是被将军（非法局面）
  const enemyKing = xqFindGeneral(board, xqOther(color));
  if (enemyKing >= 0 && xqCol(enemyKing) === kc) {
    const er = xqRow(enemyKing);
    const from = Math.min(er, kr) + 1;
    const to = Math.max(er, kr);
    let blocked = false;
    for (let r = from; r < to; r++) if (board[xqIndex(r, kc)]) { blocked = true; break; }
    if (!blocked) return true;
  }
  return false;
}

/** 单机状态里 player=红、ai=黑；联机映射后的视角状态可能把 player 映射成黑方，因此按 state 的颜色字段取色。 */
function xqSideColor(state, side) {
  if (state && (state.playerColor === 'red' || state.playerColor === 'black') && (state.aiColor === 'red' || state.aiColor === 'black')) {
    return side === 'player' ? state.playerColor : state.aiColor;
  }
  return side === 'player' ? 'red' : 'black';
}

function legalXiangqiActions(state, side) {
  if (!state || state.over || state.turn !== side) return [];
  const color = xqSideColor(state, side);
  const pseudo = xqPseudoMoves(state.board, color);
  const legal = [];
  for (const m of pseudo) {
    const board = state.board.slice();
    board[m.to] = board[m.from];
    board[m.from] = null;
    if (!xqIsInCheck(board, color)) legal.push(m);
  }
  return legal;
}

function sameXqAction(a, b) {
  return !!a && !!b && a.type === 'move' && b.type === 'move' && a.from === b.from && a.to === b.to;
}

function applyXiangqiAction(state, action) {
  if (!state || state.over) throw new Error('对局已结束');
  const side = state.turn;
  const color = xqSideColor(state, side);
  const legal = legalXiangqiActions(state, side);
  if (!legal.some((m) => sameXqAction(m, action))) throw new Error('无效的走棋');
  const next = {
    ...state,
    board: state.board.slice(),
    ply: state.ply + 1,
    events: [],
    over: false,
    winner: null,
  };
  const piece = next.board[action.from];
  const captured = next.board[action.to];
  next.board[action.to] = piece;
  next.board[action.from] = null;
  next.events = [{
    type: 'move',
    side,
    from: action.from,
    to: action.to,
    piece: piece ? { type: piece.type, color: piece.color } : null,
    captured: captured ? { type: captured.type, color: captured.color } : null,
  }];
  const nextSide = side === 'player' ? 'ai' : 'player';
  next.turn = nextSide;
  if (captured && captured.type === 'K') {
    next.over = true;
    next.winner = side;
    return next;
  }
  const replies = legalXiangqiActions(next, nextSide);
  if (replies.length === 0) {
    next.over = true;
    next.winner = side;
  }
  return next;
}

function chooseXiangqiAiAction(state) {
  if (!state || state.over || state.turn !== 'ai') return null;
  const actions = legalXiangqiActions(state, 'ai');
  if (!actions.length) return null;
  let best = null;
  let bestScore = -Infinity;
  for (const action of actions) {
    let next;
    try { next = applyXiangqiAction(state, action); } catch (_err) { continue; }
    const ev = next.events[0];
    let score = 0.01 + Math.random() * 0.05;
    if (next.over && next.winner === 'ai') score += 100000 - next.ply * 0.001;
    if (ev && ev.captured) score += (XQ_VALUE[ev.captured.type] || 0) * 10;
    if (!next.over) {
      const replies = legalXiangqiActions(next, 'player');
      let worst = 0;
      for (const rep of replies) {
        const target = next.board[rep.to];
        if (target) worst = Math.max(worst, XQ_VALUE[target.type] || 0);
      }
      score -= worst * 8.5;
      // small preference for keeping our pieces mobile / active
      score += Math.min(replies.length, 50) * 0.002;
    }
    // slight forward/central development bonus
    const mover = state.board[action.from];
    if (mover && (mover.type === 'N' || mover.type === 'C' || mover.type === 'R')) {
      const tr = xqRow(action.to);
      const tc = xqCol(action.to);
      score += (9 - Math.abs(tc - 4)) * 0.01 + (tr >= 2 && tr <= 7 ? 0.01 : 0);
    }
    if (score > bestScore) { bestScore = score; best = action; }
  }
  return best;
}

function cloneXqEvents(events) {
  return (Array.isArray(events) ? events : []).map((ev) => ({
    ...ev,
    piece: ev.piece ? { ...ev.piece } : ev.piece,
    captured: ev.captured ? { ...ev.captured } : ev.captured,
  }));
}

function xqToView(state) {
  return {
    game: 'xiangqi',
    board: state.board.map((p) => (p ? { type: p.type, color: p.color } : null)),
    turnSeat: state.turn === 'player' ? 'A' : 'B',
    colors: { A: 'red', B: 'black' },
    ply: state.ply,
    over: state.over,
    winner: state.winner === 'player' ? 'A' : state.winner === 'ai' ? 'B' : null,
    events: cloneXqEvents(state.events),
  };
}

export const XIANGQI = {
  id: 'xiangqi',
  name: '中国象棋',
  tagline: '楚河汉界 · 红先黑后',
  rows: XQ_ROWS,
  cols: XQ_COLS,
  boardType: 'xiangqi',
  rules: XQ_RULES,
  createGame: createXiangqiGame,
  legalActions: legalXiangqiActions,
  applyAction: applyXiangqiAction,
  chooseAiAction: chooseXiangqiAiAction,
  toView: xqToView,
};
