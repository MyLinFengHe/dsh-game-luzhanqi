// 游戏盒子：象棋 / 五子棋规则与 AI 测试
import test from 'node:test';
import assert from 'node:assert/strict';
import { LUZHANQI } from '../src/luzhanqi.js';
import { XIANGQI } from '../src/xiangqi.js';
import { GOMOKU } from '../src/gomoku.js';
import { GAMES } from '../server/games.js';

test('游戏盒子注册：工兵司令团（默认）、中国象棋、五子棋', () => {
  assert.deepEqual(Object.keys(GAMES).sort(), ['gomoku', 'luzhanqi', 'xiangqi']);
  assert.equal(GAMES.luzhanqi.name, '工兵司令团');
  assert.equal(GAMES.xiangqi.name, '中国象棋');
  assert.equal(GAMES.gomoku.name, '五子棋');
  assert.equal(LUZHANQI.createGame(1).board.length, 60);
  assert.equal(XIANGQI.createGame().board.length, 90);
  assert.equal(GOMOKU.createGame().board.length, 225);

  const xq = XIANGQI.toView(XIANGQI.createGame());
  assert.equal(xq.game, 'xiangqi');
  assert.deepEqual(xq.colors, { A: 'red', B: 'black' });
  assert.equal(xq.board.length, 90);
  assert.equal(xq.board.filter(Boolean).length, 32);

  const gm = GOMOKU.toView(GOMOKU.createGame());
  assert.equal(gm.game, 'gomoku');
  assert.deepEqual(gm.colors, { A: 'black', B: 'white' });
  assert.equal(gm.board.length, 225);

  // 工兵司令团的视图仍然脱敏
  const lz = LUZHANQI.toView(LUZHANQI.createGame(7));
  assert.equal(lz.game, 'luzhanqi');
  assert.ok(lz.board.every((c) => c === null || c.revealed === false));
  assert.ok(!JSON.stringify(lz).includes('seed'));
});

test('象棋：开局、兵卒前进、炮隔子吃、将帅照面禁着、AI 合法', () => {
  const s = XIANGQI.createGame();
  assert.equal(s.board.filter(Boolean).length, 32);
  const moves = XIANGQI.legalActions(s, 'player');
  assert.ok(moves.length > 30, '红方开局着法数量：' + moves.length);
  assert.equal(XIANGQI.legalActions(s, 'ai').length, 0, '不是黑方回合');

  // 红兵 (行6列0=54) 前进一格到 行5列0=45
  assert.ok(moves.some((m) => m.from === 54 && m.to === 45), '红兵可前进一步');
  const s2 = XIANGQI.applyAction(s, { type: 'move', from: 54, to: 45 });
  assert.equal(s2.turn, 'ai');
  assert.equal(s2.board[45].type, 'P');
  assert.equal(s2.board[45].color, 'red');
  assert.equal(s2.board[54], null);
  assert.equal(s2.events[0].from, 54);
  assert.equal(s2.events[0].to, 45);
  assert.equal(s2.events[0].side, 'player');

  // 炮隔一个炮架吃子
  const base = new Array(90).fill(null);
  base[85] = { type: 'K', color: 'red' };   // 行9列4
  base[4] = { type: 'K', color: 'black' };  // 行0列4
  base[45] = { type: 'C', color: 'red' };   // 行5列0
  base[47] = { type: 'N', color: 'red' };   // 行5列2（炮架）
  base[49] = { type: 'R', color: 'black' }; // 行5列4（目标）
  base[67] = { type: 'B', color: 'red' };   // 行7列4：挡住黑车对红帅的将军，同时挡住将帅照面
  const st = { game: 'xiangqi', board: base, turn: 'player', playerColor: 'red', aiColor: 'black', over: false, winner: null, ply: 10, events: [] };
  const lm = XIANGQI.legalActions(st, 'player');
  assert.ok(lm.some((m) => m.from === 45 && m.to === 49), '炮可以隔着炮架吃子');
  assert.ok(!lm.some((m) => m.from === 45 && m.to === 48), '炮不能越过炮架走到空位');

  // 没有炮架时，炮不能吃子
  const base2 = base.slice();
  base2[47] = null;
  const st2 = { ...st, board: base2 };
  const lm2 = XIANGQI.legalActions(st2, 'player');
  assert.ok(!lm2.some((m) => m.from === 45 && m.to === 49), '没有炮架时炮不能吃子');
  assert.ok(lm2.some((m) => m.from === 45 && m.to === 48), '炮可以走到空位');

  // 将帅照面禁着：红车是中间唯一的遮挡，横移会让将帅照面（非法），沿同列移动则仍可
  const base3 = new Array(90).fill(null);
  base3[85] = { type: 'K', color: 'red' };
  base3[4] = { type: 'K', color: 'black' };
  base3[49] = { type: 'R', color: 'red' }; // 行5列4
  const st3 = { ...st, board: base3 };
  const lm3 = XIANGQI.legalActions(st3, 'player');
  assert.ok(!lm3.some((m) => m.from === 49 && m.to === 48), '挡住将帅照面的车不能横移');
  assert.ok(lm3.some((m) => m.from === 49 && m.to === 40), '车沿同一列移动仍合法');

  // AI 返回合法着法
  const aiMove = XIANGQI.chooseAiAction(s2);
  assert.ok(aiMove && XIANGQI.legalActions(s2, 'ai').some((m) => m.from === aiMove.from && m.to === aiMove.to));
  // 非法着法被 apply 拒绝
  assert.throws(() => XIANGQI.applyAction(s, { type: 'move', from: 0, to: 1 }), /无效/);
});

test('五子棋：落子、五子连珠、白方 AI 会立即取胜 / 堵四', () => {
  let s = GOMOKU.createGame();
  assert.equal(GOMOKU.legalActions(s, 'player').length, 225);
  assert.equal(GOMOKU.legalActions(s, 'ai').length, 0);
  // 黑方在 行0列0..4（0..4）连成五子；白方 行1列0..3（15..18）
  for (const i of [0, 15, 1, 16, 2, 17, 3, 18, 4]) s = GOMOKU.applyAction(s, { type: 'place', index: i });
  assert.equal(s.over, true);
  assert.equal(s.winner, 'player');
  assert.equal(s.ply, 9);
  assert.equal(GOMOKU.toView(s).winner, 'A');
  assert.equal(GOMOKU.toView(s).game, 'gomoku');
  assert.throws(() => GOMOKU.applyAction(s, { type: 'place', index: 5 }), /结束/);

  const base = (stones) => {
    const board = new Array(225).fill(null);
    for (const [i, color] of stones) board[i] = { color };
    return { game: 'gomoku', board, turn: 'ai', playerColor: 'black', aiColor: 'white', over: false, winner: null, ply: stones.length, events: [] };
  };
  // 白方 行5列0..3（75..78）可以下在列4（79）立即连五
  const st = base([[75, 'white'], [76, 'white'], [77, 'white'], [78, 'white'], [150, 'black'], [151, 'black'], [152, 'black'], [153, 'black']]);
  const pick = GOMOKU.chooseAiAction(st);
  assert.ok(pick && pick.type === 'place');
  const after = GOMOKU.applyAction(st, pick);
  assert.equal(after.over, true);
  assert.equal(after.winner, 'ai');

  // 黑方在 行10列0..3（150..153）有活四，白方没有立即胜，必须堵列4（154）
  const st3 = base([[150, 'black'], [151, 'black'], [152, 'black'], [153, 'black'], [0, 'white']]);
  const blk = GOMOKU.chooseAiAction(st3);
  assert.ok(blk);
  assert.equal(blk.index, 154, 'AI 应堵住黑方的冲四');

  // 视图完整（无隐藏信息）
  const v = GOMOKU.toView(st);
  assert.equal(v.board.length, 225);
  assert.equal(v.board[150].color, 'black');
  assert.equal(v.colors.B, 'white');
});
