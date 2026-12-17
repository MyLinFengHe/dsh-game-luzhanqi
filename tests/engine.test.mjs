import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, legalActions, legalTargets, applyAction, resolveCombat, attackerCanCapture,
  CAMPS, HQS, CELLS, PIECE_KINDS, PIECE_INFO, indexOf,
} from '../src/engine.js';
import { chooseAiAction } from '../src/ai.js';

function stateWith(overrides = {}) {
  return {
    seed: 1,
    board: new Array(CELLS).fill(null),
    turn: 'player',
    playerColor: 'red',
    aiColor: 'black',
    over: false,
    winner: null,
    ply: 0,
    events: [],
    ...overrides,
  };
}

function put(state, r, c, type, color, revealed = true) {
  const i = indexOf(r, c);
  state.board[i] = { type, color, revealed };
  return i;
}

// 在角落放一枚暗棋，避免单测里 AI 立刻无棋可走而结束
function arena() {
  const s = stateWith();
  put(s, 11, 0, 'paizhang', 'black', false);
  return s;
}

test('createGame：50 枚暗棋，双方各 25，行营为空', () => {
  const g = createGame(12345);
  const pieces = g.board.filter(Boolean);
  assert.equal(pieces.length, 50);
  assert.equal(pieces.filter((p) => p.color === 'red').length, 25);
  assert.equal(pieces.filter((p) => p.revealed).length, 0);
  for (const i of CAMPS) assert.equal(g.board[i], null);
  for (const k of PIECE_KINDS) {
    assert.equal(pieces.filter((p) => p.type === k.type).length, k.count * 2, k.type);
  }
  assert.equal(g.playerColor, null);
  assert.equal(g.turn, 'player');
  assert.equal(g.over, false);
});

test('开局只有 50 个翻牌动作，且不是 AI 回合', () => {
  const g = createGame(1);
  const acts = legalActions(g, 'player');
  assert.equal(acts.length, 50);
  assert.ok(acts.every((a) => a.type === 'flip'));
  assert.equal(legalActions(g, 'ai').length, 0);
});

test('首翻定色并轮到 AI', () => {
  const g = createGame(42);
  const i = g.board.findIndex((p) => p && p.color === 'black' && !p.revealed);
  const next = applyAction(g, { type: 'flip', index: i });
  assert.equal(next.playerColor, 'black');
  assert.equal(next.aiColor, 'red');
  assert.equal(next.turn, 'ai');
  assert.equal(next.board[i].revealed, true);
  assert.equal(next.over, false);
  assert.ok(legalActions(next, 'ai').length > 0);
});

test('司令吃军长；同级同归于尽；炸弹同归于尽', () => {
  let s = arena();
  let from = put(s, 5, 0, 'siling', 'red');
  let to = put(s, 5, 1, 'junzhang', 'black');
  let n = applyAction(s, { type: 'move', from, to });
  assert.equal(n.board[to].type, 'siling');
  assert.equal(n.board[from], null);
  assert.equal(n.events[0].combat, 'attacker-wins');

  s = arena();
  from = put(s, 5, 0, 'siling', 'red');
  to = put(s, 5, 1, 'siling', 'black');
  n = applyAction(s, { type: 'move', from, to });
  assert.equal(n.board[from], null);
  assert.equal(n.board[to], null);
  assert.equal(n.events[0].combat, 'trade');

  s = arena();
  from = put(s, 5, 0, 'paizhang', 'red');
  to = put(s, 5, 1, 'zhadan', 'black');
  n = applyAction(s, { type: 'move', from, to });
  assert.equal(n.board[from], null);
  assert.equal(n.board[to], null);
  assert.equal(n.events[0].combat, 'trade');

  s = arena();
  from = put(s, 5, 0, 'zhadan', 'red');
  to = put(s, 5, 1, 'siling', 'black');
  n = applyAction(s, { type: 'move', from, to });
  assert.equal(n.board[from], null);
  assert.equal(n.board[to], null);
  assert.equal(n.events[0].combat, 'trade');
});

test('地雷：工兵挖雷存活；其他被吃；炸弹同归于尽', () => {
  let s = arena();
  let from = put(s, 5, 0, 'gongbing', 'red');
  let to = put(s, 5, 1, 'dilei', 'black');
  let n = applyAction(s, { type: 'move', from, to });
  assert.equal(n.board[to].type, 'gongbing');
  assert.equal(n.board[from], null);
  assert.equal(n.events[0].combat, 'attacker-wins');

  s = arena();
  from = put(s, 5, 0, 'paizhang', 'red');
  to = put(s, 5, 1, 'dilei', 'black');
  n = applyAction(s, { type: 'move', from, to });
  assert.equal(n.board[to].type, 'dilei');
  assert.equal(n.board[from], null);
  assert.equal(n.events[0].combat, 'defender-wins');

  s = arena();
  from = put(s, 5, 0, 'zhadan', 'red');
  to = put(s, 5, 1, 'dilei', 'black');
  n = applyAction(s, { type: 'move', from, to });
  assert.equal(n.board[from], null);
  assert.equal(n.board[to], null);
  assert.equal(n.events[0].combat, 'trade');
});

test('吃掉军旗立即获胜', () => {
  const s = arena();
  const from = put(s, 5, 0, 'paizhang', 'red');
  const to = put(s, 5, 1, 'junqi', 'black');
  const n = applyAction(s, { type: 'move', from, to });
  assert.equal(n.over, true);
  assert.equal(n.winner, 'player');
  assert.equal(n.board[from], null);
  assert.equal(n.board[to].type, 'paizhang');
  assert.equal(n.events[0].combat, 'flag');
});

test('地雷与军旗不可移动', () => {
  const s = arena();
  const mine = put(s, 5, 2, 'dilei', 'red');
  const flag = put(s, 5, 3, 'junqi', 'red');
  assert.deepEqual(legalTargets(s, mine), []);
  assert.deepEqual(legalTargets(s, flag), []);
});

test('行营中的棋子不可被攻击，但自己可以走出去攻击', () => {
  let s = arena();
  const camp = put(s, 2, 1, 'siling', 'black');
  const attacker = put(s, 1, 0, 'paizhang', 'red');
  assert.ok(!legalTargets(s, attacker).includes(camp), '不能吃行营里的敌子');

  s = arena();
  const redCamp = put(s, 2, 1, 'siling', 'red');
  const victim = put(s, 2, 0, 'paizhang', 'black');
  assert.ok(legalTargets(s, redCamp).includes(victim), '行营里的棋子可以打出去');
});

test('铁路：普通棋子直线任意步，不能拐弯，不能穿子', () => {
  let s = arena();
  const from = put(s, 1, 0, 'lvzhang', 'red');
  let targets = legalTargets(s, from);
  for (const i of [indexOf(1, 1), indexOf(1, 2), indexOf(1, 3), indexOf(1, 4), indexOf(2, 0), indexOf(5, 0), indexOf(10, 0)]) {
    assert.ok(targets.includes(i), '应能到达 ' + i);
  }
  assert.ok(!targets.includes(indexOf(2, 2)));
  assert.ok(!targets.includes(indexOf(3, 1)));

  s = arena();
  const f2 = put(s, 1, 0, 'lvzhang', 'red');
  put(s, 1, 2, 'paizhang', 'black');
  targets = legalTargets(s, f2);
  assert.ok(targets.includes(indexOf(1, 1)));
  assert.ok(targets.includes(indexOf(1, 2)), '可以吃挡路棋子');
  assert.ok(!targets.includes(indexOf(1, 3)), '不能穿过棋子');
  assert.ok(!targets.includes(indexOf(1, 4)), '不能穿过棋子');
});

test('工兵：铁路可拐弯，不能穿过任何棋子', () => {
  let s = arena();
  const from = put(s, 1, 0, 'gongbing', 'red');
  let targets = legalTargets(s, from);
  assert.ok(targets.includes(indexOf(1, 4)));
  assert.ok(targets.includes(indexOf(10, 0)));
  assert.ok(targets.includes(indexOf(10, 4)));
  assert.ok(targets.includes(indexOf(1, 4)));

  // 堵住起点的两个铁路出口，工兵只能在原地吃挡路的棋子，不能穿过它们
  s = arena();
  const f2 = put(s, 1, 0, 'gongbing', 'red');
  put(s, 1, 1, 'paizhang', 'black');
  put(s, 2, 0, 'paizhang', 'black');
  targets = legalTargets(s, f2);
  assert.ok(targets.includes(indexOf(1, 1)), '可吃挡路的棋子');
  assert.ok(targets.includes(indexOf(2, 0)), '可吃挡路的棋子');
  assert.ok(!targets.includes(indexOf(1, 2)), '不能穿过棋子');
  assert.ok(!targets.includes(indexOf(3, 0)), '不能穿过棋子');
  assert.ok(!targets.includes(indexOf(1, 4)), '不能穿过棋子');
  assert.ok(!targets.includes(indexOf(10, 4)), '不能穿过棋子');
});

test('山界：中线第 2、4 列不通，第 1、3、5 列可过', () => {
  let s = arena();
  const from = put(s, 5, 1, 'paizhang', 'red');
  let targets = legalTargets(s, from);
  assert.ok(!targets.includes(indexOf(6, 1)));
  assert.ok(targets.includes(indexOf(5, 0)));
  assert.ok(targets.includes(indexOf(5, 2)));

  s = arena();
  const f3 = put(s, 5, 3, 'paizhang', 'red');
  assert.ok(!legalTargets(s, f3).includes(indexOf(6, 3)));

  s = arena();
  const center = put(s, 5, 2, 'paizhang', 'red');
  assert.ok(legalTargets(s, center).includes(indexOf(6, 2)), '中线第 3 列前线铁路可过');
});

test('行营斜走一格', () => {
  const s = arena();
  const from = put(s, 1, 0, 'paizhang', 'red');
  const camp = indexOf(2, 1);
  assert.ok(legalTargets(s, from).includes(camp), '可斜着进入行营');

  const s2 = arena();
  s2.board[camp] = { type: 'paizhang', color: 'red', revealed: true };
  assert.ok(legalTargets(s2, camp).includes(indexOf(1, 0)), '可从行营斜着出来');
});

test('无棋可走判负', () => {
  const s = stateWith();
  put(s, 5, 0, 'paizhang', 'red');
  put(s, 5, 3, 'dilei', 'black');
  put(s, 5, 4, 'junqi', 'black');
  const n = applyAction(s, { type: 'move', from: indexOf(5, 0), to: indexOf(5, 1) });
  assert.equal(n.over, true);
  assert.equal(n.winner, 'player');
  assert.ok(n.events.some((e) => e.type === 'no-moves' && e.side === 'ai'));
});

test('非法动作抛错', () => {
  const s = arena();
  const from = put(s, 5, 0, 'paizhang', 'red');
  assert.throws(() => applyAction(s, { type: 'move', from, to: indexOf(0, 0) }));
  assert.throws(() => applyAction(s, { type: 'move', from: indexOf(11, 0), to: indexOf(10, 0) }), '不能移动暗棋或对方棋子');
  assert.throws(() => applyAction(s, { type: 'flip', index: from }), '已翻开的不能再翻');
  // 给黑方一个翻牌动作，避免推进后对局结束
  assert.throws(() => applyAction(s, { type: 'flip', index: 999 }));
});

test('attackerCanCapture 只看已翻开的棋子', () => {
  const s = arena();
  put(s, 5, 0, 'siling', 'red');
  const victim = put(s, 5, 1, 'paizhang', 'black');
  assert.equal(attackerCanCapture(s, victim, 'player'), true);
  // 暗棋不能被判为威胁来源
  const hidden = put(s, 5, 2, 'siling', 'black', false);
  assert.equal(attackerCanCapture(s, hidden, 'player'), false);
});

test('resolveCombat 对称性', () => {
  assert.equal(resolveCombat({ type: 'gongbing' }, { type: 'dilei' }).result, 'attacker-wins');
  assert.equal(resolveCombat({ type: 'dilei' }, { type: 'gongbing' }).result, 'defender-wins');
  assert.equal(resolveCombat({ type: 'zhadan' }, { type: 'junqi' }).result, 'flag');
  assert.equal(resolveCombat({ type: 'junqi' }, { type: 'zhadan' }).result, 'trade');
});

test('AI 返回合法动作，且会优先吃军旗', () => {
  let g = createGame(7);
  const flipIndex = g.board.findIndex((p) => p && !p.revealed);
  g = applyAction(g, { type: 'flip', index: flipIndex });
  assert.equal(g.turn, 'ai');
  const action = chooseAiAction(g);
  assert.ok(action);
  const legal = legalActions(g, 'ai');
  assert.ok(legal.some((a) => JSON.stringify(a) === JSON.stringify(action)));

  const s = arena();
  s.turn = 'ai';
  const attacker = put(s, 5, 0, 'siling', 'black');
  const flag = put(s, 5, 1, 'junqi', 'red');
  const best = chooseAiAction(s);
  assert.ok(best && best.type === 'move' && best.from === attacker && best.to === flag);
});

test('随机玩家 vs AI：多局能正常结束', () => {
  for (const seed of [3, 11, 29]) {
    let g = createGame(seed);
    let steps = 0;
    while (!g.over && steps < 500) {
      if (g.turn === 'player') {
        const acts = legalActions(g, 'player');
        assert.ok(acts.length > 0);
        g = applyAction(g, acts[Math.floor(Math.random() * acts.length)]);
      } else {
        const action = chooseAiAction(g);
        assert.ok(action);
        g = applyAction(g, action);
      }
      steps++;
    }
    assert.equal(g.over, true, 'seed ' + seed + ' 在 500 步内未结束');
    assert.ok(g.winner === 'player' || g.winner === 'ai');
  }
});
