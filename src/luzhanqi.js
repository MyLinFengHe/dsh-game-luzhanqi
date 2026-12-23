/* 工兵司令团（陆战棋翻棋）适配器：把现有规则引擎与启发式 AI 包装成游戏盒子的统一接口。 */
import { createGame, legalActions, applyAction } from './engine.js';
import { chooseAiAction } from './ai.js';

const LUZHANQI_RULES = [
  '棋盘：墨色双轨带枕木的是铁路，细线是公路。金色圆圈“行营”是安全区，其中的棋子不会被吃；赭色方条“大本营”本作按普通点处理。中线橙框“前线”可通行，墨绿圆圈“山界”不可通行。',
  '开局 50 枚暗棋（双方各 25 子）随机扣放，行营为空。你先手，翻开的第一枚棋子的颜色就是你的阵营。',
  '每回合二选一：翻开一枚暗棋，或移动一枚己方已翻开的棋子。',
  '大小：司令＞军长＞师长＞旅长＞团长＞营长＞连长＞排长＞工兵；同级同归于尽。',
  '炸弹与任何棋子同归于尽（包括军旗）。地雷不能动：工兵挖雷存活，炸弹同归于尽，其他棋子碰雷被吃。',
  '军旗不能动：被对方任何棋子吃掉即输。地雷、军旗均不可移动。',
  '走法：相邻点一步（行营可斜走一格）；铁路直线任意步；工兵在铁路上可以拐弯；都不能穿过棋子。',
  '胜利：吃掉对方军旗，或对方无棋可走。',
];

function cloneLzEvents(events) {
  return (Array.isArray(events) ? events : []).map((ev) => {
    const copy = { ...ev };
    if (ev.attacker) copy.attacker = { ...ev.attacker };
    if (ev.defender) copy.defender = { ...ev.defender };
    if (ev.piece) copy.piece = { ...ev.piece };
    return copy;
  });
}

/** 公开视图：隐藏暗棋只保留 { revealed:false }，不泄露颜色、种类或 seed。 */
function lzToView(state) {
  return {
    game: 'luzhanqi',
    board: state.board.map((p) => {
      if (!p) return null;
      if (p.revealed) return { type: p.type, color: p.color, revealed: true };
      return { revealed: false };
    }),
    turnSeat: state.turn === 'player' ? 'A' : 'B',
    colors: { A: state.playerColor || null, B: state.aiColor || null },
    ply: state.ply,
    over: state.over,
    winner: state.winner === 'player' ? 'A' : state.winner === 'ai' ? 'B' : null,
    events: cloneLzEvents(state.events),
  };
}

export const LUZHANQI = {
  id: 'luzhanqi',
  name: '工兵司令团',
  tagline: '军棋陆战棋 · 翻棋',
  rows: 12,
  cols: 5,
  boardType: 'luzhanqi',
  rules: LUZHANQI_RULES,
  createGame: (seed) => createGame(seed),
  legalActions: (state, side) => legalActions(state, side),
  applyAction: (state, action) => applyAction(state, action),
  chooseAiAction: (state) => chooseAiAction(state),
  toView: lzToView,
};
