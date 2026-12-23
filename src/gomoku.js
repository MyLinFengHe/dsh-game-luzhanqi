/* 五子棋规则引擎 + 启发式 AI（15 路，无禁手；黑先）
 * 坐标：15 列 × 15 行（r0..r14 自上而下，c0..c14 自左向右）；黑方 = 座位 A（先手），白方 = 座位 B。
 * state.turn: 'player' = 黑方（A），'ai' = 白方（B）。
 */

const GM_SIZE = 15;
const GM_CELLS = GM_SIZE * GM_SIZE;
const GM_DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];

const GM_RULES = [
  '棋盘 15 路 × 15 路，黑方（座位 A）先手，白方（座位 B）后手。',
  '每回合在任意空交叉点放一颗己方棋子，棋子落下后不能移动、不能拿走。',
  '轮到某一方时若没有落子点（棋盘已满）且无人获胜，判和棋。',
  '横、竖、斜任意方向先连成 5 颗或以上同色棋子的一方获胜；本作无禁手。',
];

function gmRow(i) { return Math.floor(i / GM_SIZE); }
function gmCol(i) { return i % GM_SIZE; }
function gmIn(r, c) { return r >= 0 && r < GM_SIZE && c >= 0 && c < GM_SIZE; }
function gmSideColor(side) { return side === 'player' ? 'black' : 'white'; }

function createGomokuGame() {
  return {
    game: 'gomoku',
    board: new Array(GM_CELLS).fill(null),
    turn: 'player',
    playerColor: 'black',
    aiColor: 'white',
    over: false,
    winner: null,
    ply: 0,
    events: [],
  };
}

function legalGomokuActions(state, side) {
  if (!state || state.over || state.turn !== side) return [];
  const actions = [];
  for (let i = 0; i < GM_CELLS; i++) if (!state.board[i]) actions.push({ type: 'place', index: i });
  return actions;
}

function gmCountFrom(board, r, c, dr, dc, color) {
  let n = 0;
  let rr = r + dr;
  let cc = c + dc;
  while (gmIn(rr, cc) && board[rr * GM_SIZE + cc] && board[rr * GM_SIZE + cc].color === color) {
    n++;
    rr += dr;
    cc += dc;
  }
  return n;
}

function gmIsWinAt(board, index, color) {
  const r = gmRow(index);
  const c = gmCol(index);
  for (const [dr, dc] of GM_DIRS) {
    const total = 1 + gmCountFrom(board, r, c, dr, dc, color) + gmCountFrom(board, r, c, -dr, -dc, color);
    if (total >= 5) return true;
  }
  return false;
}

function applyGomokuAction(state, action) {
  if (!state || state.over) throw new Error('对局已结束');
  const side = state.turn;
  if (!action || action.type !== 'place' || !Number.isInteger(action.index) || action.index < 0 || action.index >= GM_CELLS) throw new Error('无效的落子');
  if (state.board[action.index]) throw new Error('这里已经有棋子');
  const color = gmSideColor(side);
  const board = state.board.slice();
  board[action.index] = { color };
  const next = {
    ...state,
    board,
    ply: state.ply + 1,
    events: [{ type: 'place', side, index: action.index, color }],
    over: false,
    winner: null,
  };
  if (gmIsWinAt(board, action.index, color)) {
    next.over = true;
    next.winner = side;
    return next;
  }
  if (next.ply >= GM_CELLS) {
    next.over = true;
    next.winner = null;
    return next;
  }
  next.turn = side === 'player' ? 'ai' : 'player';
  return next;
}

function gmPlacementScore(board, index, color) {
  const r = gmRow(index);
  const c = gmCol(index);
  let score = 0;
  for (const [dr, dc] of GM_DIRS) {
    const a = gmCountFrom(board, r, c, dr, dc, color);
    const b = gmCountFrom(board, r, c, -dr, -dc, color);
    const len = a + b + 1;
    // open ends
    const er = r + (a + 1) * dr;
    const ec = c + (a + 1) * dc;
    const fr = r - (b + 1) * dr;
    const fc = c - (b + 1) * dc;
    const openA = gmIn(er, ec) && !board[er * GM_SIZE + ec];
    const openB = gmIn(fr, fc) && !board[fr * GM_SIZE + fc];
    const opens = (openA ? 1 : 0) + (openB ? 1 : 0);
    if (len >= 5) score += 1000000;
    else if (len === 4) score += opens === 2 ? 100000 : (opens === 1 ? 12000 : 0);
    else if (len === 3) score += opens === 2 ? 9000 : (opens === 1 ? 1200 : 0);
    else if (len === 2) score += opens === 2 ? 700 : (opens === 1 ? 120 : 0);
    else if (len === 1) score += opens === 2 ? 25 : 6;
  }
  return score;
}

function chooseGomokuAiAction(state) {
  if (!state || state.over || state.turn !== 'ai') return null;
  const board = state.board;
  let center = Math.floor(GM_SIZE / 2) * GM_SIZE + Math.floor(GM_SIZE / 2);
  if (state.ply === 0 && !board[center]) return { type: 'place', index: center };
  const my = 'white';
  const opp = 'black';
  let best = null;
  let bestScore = -Infinity;
  for (let i = 0; i < GM_CELLS; i++) {
    if (board[i]) continue;
    // only cells within distance 2 of an existing stone (keeps it fast + sensible)
    let near = false;
    const r = gmRow(i);
    const c = gmCol(i);
    for (let rr = Math.max(0, r - 2); rr <= Math.min(GM_SIZE - 1, r + 2) && !near; rr++) {
      for (let cc = Math.max(0, c - 2); cc <= Math.min(GM_SIZE - 1, c + 2); cc++) {
        if (board[rr * GM_SIZE + cc]) { near = true; break; }
      }
    }
    if (!near) continue;
    const mine = gmPlacementScore(board, i, my);
    const theirs = gmPlacementScore(board, i, opp);
    // immediate win / must-block are decisive
    let score = mine + theirs * 0.86 + Math.random() * 1.5;
    if (mine >= 1000000) score += 1e12;
    else if (theirs >= 1000000) score += 5e11;
    score -= (Math.abs(r - 7) + Math.abs(c - 7)) * 0.25;
    if (score > bestScore) { bestScore = score; best = { type: 'place', index: i }; }
  }
  if (best) return best;
  // fallback: first empty cell
  for (let i = 0; i < GM_CELLS; i++) if (!board[i]) return { type: 'place', index: i };
  return null;
}

function cloneGmEvents(events) {
  return (Array.isArray(events) ? events : []).map((ev) => ({ ...ev }));
}

function gmToView(state) {
  return {
    game: 'gomoku',
    board: state.board.map((p) => (p ? { color: p.color } : null)),
    turnSeat: state.turn === 'player' ? 'A' : 'B',
    colors: { A: 'black', B: 'white' },
    ply: state.ply,
    over: state.over,
    winner: state.winner === 'player' ? 'A' : state.winner === 'ai' ? 'B' : null,
    events: cloneGmEvents(state.events),
  };
}

export const GOMOKU = {
  id: 'gomoku',
  name: '五子棋',
  tagline: '15 路棋盘 · 五子连珠',
  rows: GM_SIZE,
  cols: GM_SIZE,
  boardType: 'gomoku',
  rules: GM_RULES,
  createGame: createGomokuGame,
  legalActions: legalGomokuActions,
  applyAction: applyGomokuAction,
  chooseAiAction: chooseGomokuAiAction,
  toView: gmToView,
};
