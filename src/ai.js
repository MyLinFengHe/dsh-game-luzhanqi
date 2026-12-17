/**
 * 启发式 AI（公平：只使用已翻开棋子的信息，不读取暗棋类型）
 *  - 有吃子且划算就走；吃掉军旗直接获胜
 *  - 避免把棋子送进对方已知棋子的攻击范围（行营安全）
 *  - 被威胁的棋子会尝试逃离
 *  - 没有好棋时翻暗棋
 */
import { legalActions, applyAction, attackerCanCapture, rowOf, colOf, ROAD_ADJ } from './engine.js';

const VALUE = {
  siling: 10,
  junzhang: 9,
  shizhang: 8,
  lvzhang: 7,
  tuanzhang: 6,
  yingzhang: 5,
  lianzhang: 4,
  paizhang: 3,
  gongbing: 2.5,
  zhadan: 6,
  dilei: 1.2,
  junqi: 100,
};

export function chooseAiAction(state) {
  if (!state || state.over || state.turn !== 'ai') return null;
  const actions = legalActions(state, 'ai');
  if (actions.length === 0) return null;

  const aiColor = state.aiColor;
  const enemyColor = aiColor === 'red' ? 'black' : 'red';

  let enemyFlag = -1;
  if (state.playerColor !== null) {
    for (let i = 0; i < state.board.length; i++) {
      const p = state.board[i];
      if (p && p.revealed && p.color === enemyColor && p.type === 'junqi') { enemyFlag = i; break; }
    }
  }

  const threatened = new Set();
  if (state.playerColor !== null) {
    for (let i = 0; i < state.board.length; i++) {
      const p = state.board[i];
      if (!p || !p.revealed || p.color !== aiColor) continue;
      if (attackerCanCapture(state, i, 'player')) threatened.add(i);
    }
  }

  let best = null;
  let bestScore = -Infinity;
  for (const action of actions) {
    const score = scoreAction(state, action, aiColor, enemyFlag, threatened);
    if (score > bestScore) { bestScore = score; best = action; }
  }
  return best;
}

function scoreAction(state, action, aiColor, enemyFlag, threatened) {
  const noise = Math.random();

  if (action.type === 'flip') {
    let score = 3 + noise * 2.5;
    let support = 0;
    for (const n of ROAD_ADJ[action.index]) {
      const p = state.board[n];
      if (p && p.revealed && p.color === aiColor) support++;
    }
    score += Math.min(support, 3) * 0.45;
    return score;
  }

  const next = applyAction(state, action);
  const ev = next.events[0];
  const atkVal = VALUE[ev.attacker.type] ?? 3;
  let score = noise * 0.3;

  if (ev.combat === 'flag') return 10000 + noise;

  if (ev.defender) {
    const defVal = VALUE[ev.defender.type] ?? 3;
    if (ev.combat === 'attacker-wins') score += 4 + defVal;
    else if (ev.combat === 'defender-wins') score -= atkVal;
    else if (ev.combat === 'trade') score += defVal - atkVal;
  }

  const alive = next.board[action.to];
  if (alive && (ev.combat === 'move' || ev.combat === 'attacker-wins')) {
    if (attackerCanCapture(next, action.to, 'player')) score -= atkVal * 0.9;
    else if (ev.combat === 'move') score += 0.15;
  }

  if (threatened.has(action.from)) score += atkVal * 0.35;

  if (alive && enemyFlag >= 0) {
    const d1 = Math.abs(rowOf(action.from) - rowOf(enemyFlag)) + Math.abs(colOf(action.from) - colOf(enemyFlag));
    const d2 = Math.abs(rowOf(action.to) - rowOf(enemyFlag)) + Math.abs(colOf(action.to) - colOf(enemyFlag));
    if (d2 < d1) score += ev.attacker.type === 'gongbing' ? 0.8 : 0.4;
    if (d2 === 1) score += 0.6;
  }

  return score;
}
