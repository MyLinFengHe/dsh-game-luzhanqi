/* 工兵司令团 · Web UI（React.createElement，无 JSX） */

const h = React.createElement;
const ROLE_KEY = 'gbs.roles.v1';
const BOARD_THEME_KEY = 'gbs.board.v1';
const AI_MODEL_KEY = 'gbs.aiModel.v1';
const AI_SYSTEM_PROMPT = '你在替棋局游戏中的 AI 方走棋。请严格根据给出的棋盘信息和合法动作列表选择一个动作，不要猜测看不到的信息。必须只从列出的编号里选一个，并且只输出 JSON：{"action": 编号}。不要输出解释、不要使用代码块。';
const GAME_ADAPTERS = { luzhanqi: LUZHANQI, xiangqi: XIANGQI, gomoku: GOMOKU };
const GAME_ORDER = ['luzhanqi', 'xiangqi', 'gomoku'];
const DEFAULT_GAME_ID = 'luzhanqi';
const GAME_ID_KEY = 'gbs.gameId.v1';
const gameSaveKey = (gameId) => 'gbs.game.v2.' + gameId;
const LEGACY_SAVE_KEY = 'gbs.game.v1';

// 棋盘在 SVG 里的几何：横向步距 100，纵向步距 58（棋盘比最初更宽），中线标牌带 44
const UNIT = 100;
const ROW_STEP = 58;
const ROW_BAND = 44;
const VIEW_W = COLS * UNIT;
const VIEW_H = ROWS * ROW_STEP + ROW_BAND;
const BAND_CY = 6 * ROW_STEP + ROW_BAND / 2;
const BOARD_FONT = "'Microsoft YaHei', 'PingFang SC', 'SimSun', serif";

function pointXY(i) {
  const r = rowOf(i);
  const c = colOf(i);
  return { x: c * UNIT + 50, y: r * ROW_STEP + (r >= 6 ? ROW_BAND : 0) + ROW_STEP / 2 };
}

const BOARD_LINES = (() => {
  const lines = [];
  const seen = new Set();
  for (let a = 0; a < CELLS; a++) {
    for (const b of ROAD_ADJ[a]) {
      if (a > b) continue;
      const key = a + '-' + b;
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push({ a, b, rail: isRailEdge(a, b) });
    }
  }
  return lines;
})();

// 静态棋盘底图：水墨远山 + 框 + 公路 + 双轨铁路 + 大本营 + 行营 + 点位 + 中线标牌
const BOARD_BACKGROUND = (() => {
  const kids = [];

  kids.push(
    h('circle', { key: 'ink-sun', cx: 434, cy: 66, r: 22, fill: '#c9955c', opacity: 0.10 }),
    h('path', { key: 'ink-top', d: 'M0 0 H500 V54 L462 32 L426 50 L388 26 L348 48 L306 24 L264 46 L222 28 L180 50 L140 22 L100 44 L60 28 L0 52 Z', fill: '#5c6a64', opacity: 0.10 }),
    h('path', { key: 'ink-bottom', d: 'M0 740 V650 L50 684 L90 654 L130 694 L170 662 L210 700 L250 670 L290 712 L330 676 L370 718 L410 686 L450 722 L500 692 V740 Z', fill: '#4e5c56', opacity: 0.11 }),
    h('path', { key: 'ink-bottom2', d: 'M300 740 L340 694 L380 716 L420 684 L460 716 L500 692 V740 Z', fill: '#3f4c47', opacity: 0.08 }),
    h('ellipse', { key: 'ink-mist1', cx: 92, cy: 78, rx: 80, ry: 10, fill: '#8c9a94', opacity: 0.06 }),
    h('ellipse', { key: 'ink-mist2', cx: 410, cy: 660, rx: 90, ry: 12, fill: '#8c9a94', opacity: 0.06 }),
    h('path', { key: 'ink-bird1', d: 'M64 74 q6 -4 12 0 q6 -4 12 0', fill: 'none', stroke: '#5c6a64', strokeWidth: 1.4, opacity: 0.34, strokeLinecap: 'round' }),
    h('path', { key: 'ink-bird2', d: 'M98 64 q4 -3 8 0 q4 -3 8 0', fill: 'none', stroke: '#5c6a64', strokeWidth: 1.2, opacity: 0.26, strokeLinecap: 'round' }),
  );

  kids.push(h('rect', {
    key: 'frame', x: 14, y: 14, width: VIEW_W - 28, height: VIEW_H - 28,
    rx: 10, className: 'gbs-frame',
  }));

  for (let k = 0; k < BOARD_LINES.length; k++) {
    const l = BOARD_LINES[k];
    if (l.rail) continue;
    const a = pointXY(l.a);
    const b = pointXY(l.b);
    kids.push(h('line', { key: 'rd' + k, x1: a.x, y1: a.y, x2: b.x, y2: b.y, className: 'gbs-road' }));
  }

  for (let k = 0; k < BOARD_LINES.length; k++) {
    const l = BOARD_LINES[k];
    if (!l.rail) continue;
    const a = pointXY(l.a);
    const b = pointXY(l.b);
    kids.push(h('line', { key: 'rl' + k, x1: a.x, y1: a.y, x2: b.x, y2: b.y, className: 'gbs-rail-outer' }));
    kids.push(h('line', { key: 'rli' + k, x1: a.x, y1: a.y, x2: b.x, y2: b.y, className: 'gbs-rail-inner' }));
    kids.push(h('line', { key: 'rlt' + k, x1: a.x, y1: a.y, x2: b.x, y2: b.y, className: 'gbs-rail-ties' }));
  }

  for (const i of HQS) {
    const p = pointXY(i);
    kids.push(h('rect', { key: 'hq' + i, x: p.x - 43, y: p.y - 17, width: 86, height: 34, rx: 4, className: 'gbs-hq' }));
    kids.push(h('text', { key: 'hqt' + i, x: p.x, y: p.y + 5, textAnchor: 'middle', className: 'gbs-hq-label' }, '大本营'));
  }

  for (const i of CAMPS) {
    const p = pointXY(i);
    kids.push(h('circle', { key: 'cp' + i, cx: p.x, cy: p.y, r: 25, className: 'gbs-camp' }));
    kids.push(h('text', { key: 'cpa' + i, x: p.x, y: p.y + 6, textAnchor: 'middle', className: 'gbs-camp-label' }, '行营'));
  }

  for (let i = 0; i < CELLS; i++) {
    if (CAMPS.has(i)) continue;
    const p = pointXY(i);
    kids.push(h('circle', { key: 'pt' + i, cx: p.x, cy: p.y, r: 3.3, className: 'gbs-dot' }));
  }

  for (let c = 0; c < COLS; c++) {
    const x = c * UNIT + 50;
    if (c === 0 || c === 2 || c === 4) {
      kids.push(h('rect', { key: 'bb' + c, x: x - 33, y: BAND_CY - 21, width: 66, height: 42, rx: 4, className: 'gbs-band-box' }));
      kids.push(h('text', { key: 'bbta' + c, x, y: BAND_CY - 1, textAnchor: 'middle', className: 'gbs-band-text' }, '前线'));
      kids.push(h('text', { key: 'bbtb' + c, x, y: BAND_CY + 11, textAnchor: 'middle', className: 'gbs-band-sub' }, '可通行'));
    } else {
      kids.push(h('circle', { key: 'bc' + c, cx: x, cy: BAND_CY, r: 22, className: 'gbs-band-circle' }));
      kids.push(h('text', { key: 'bct' + c, x, y: BAND_CY - 1, textAnchor: 'middle', className: 'gbs-band-text-light' }, '山界'));
      kids.push(h('text', { key: 'bcs' + c, x, y: BAND_CY + 10, textAnchor: 'middle', className: 'gbs-band-sub-light' }, '不可通行'));
    }
  }
  return kids;
})();

// ============================ 角色库（AI Girls Atlas / ApprenTice） ============================

const CHARACTERS = [
  { id: 'deepseek', name: 'DeepSeek' },
  { id: 'gpt', name: 'ChatGPT' },
  { id: 'claude', name: 'Claude' },
  { id: 'gemini', name: 'Gemini' },
  { id: 'qwen', name: '通义千问' },
  { id: 'kimi', name: 'Kimi' },
  { id: 'glm', name: '智谱 GLM' },
  { id: 'grok', name: 'Grok' },
];
const EXPECTED_CHARACTER_IDS = CHARACTERS.map((c) => c.id);

const DEFAULT_ROLES = {
  player: { character: 'gemini', variant: 'girl' },
  ai: { character: 'deepseek', variant: 'girl' },
};

function findCharacter(id) {
  for (const c of CHARACTERS) if (c.id === id) return c;
  return null;
}

function loadRoles() {
  try {
    const raw = window.localStorage.getItem(ROLE_KEY);
    if (raw) {
      const v = JSON.parse(raw);
      const norm = (r, fallback) => {
        if (!r || typeof r !== 'object' || !findCharacter(r.character)) return { ...fallback };
        return { character: r.character, variant: r.variant === 'chibi' ? 'chibi' : 'girl' };
      };
      const p = norm(v.player, DEFAULT_ROLES.player);
      const a = norm(v.ai, DEFAULT_ROLES.ai);
      if (p && a) return { player: p, ai: a };
    }
  } catch (_err) { /* ignore */ }
  return { player: { ...DEFAULT_ROLES.player }, ai: { ...DEFAULT_ROLES.ai } };
}

function saveRoles(roles) {
  try { window.localStorage.setItem(ROLE_KEY, JSON.stringify(roles)); } catch (_err) { /* ignore */ }
}

function roleImage(role) {
  const images = (typeof GBS_CHARACTER_IMAGES === 'object' && GBS_CHARACTER_IMAGES) || {};
  const def = (role && findCharacter(role.character)) || CHARACTERS[0];
  const variant = role && role.variant === 'chibi' ? 'chibi' : 'girl';
  return images[def.id + '-' + variant] || images[def.id + '-girl'] || '';
}

function roleLabelOf(role) {
  const def = (role && findCharacter(role.character)) || CHARACTERS[0];
  return def.name + ' · ' + (role && role.variant === 'chibi' ? 'Q版' : '常规');
}

// ============================ 棋盘背景 ============================

const BOARD_THEMES = [
  { id: 'paper', name: '水墨宣纸' },
  { id: 'fuchun', name: '富春山居' },
  { id: 'qianli', name: '千里江山' },
  { id: 'wood', name: '古木纹' },
];

function loadBoardTheme() {
  try {
    const id = window.localStorage.getItem(BOARD_THEME_KEY);
    if (id && BOARD_THEMES.some((t) => t.id === id)) return id;
  } catch (_err) { /* ignore */ }
  return 'paper';
}

function saveBoardTheme(id) {
  try { window.localStorage.setItem(BOARD_THEME_KEY, id); } catch (_err) { /* ignore */ }
}

function boardThemeCss(id) {
  const images = (typeof GBS_BOARD_IMAGES === 'object' && GBS_BOARD_IMAGES) || {};
  const url = (key) => (images[key] ? 'url("' + images[key] + '")' : '');
  if (id === 'fuchun' && images.fuchun) {
    return 'linear-gradient(rgba(250,246,236,.50), rgba(250,246,236,.50)), ' + url('fuchun') + ' center / cover no-repeat, #f6f2e7';
  }
  if (id === 'qianli' && images.qianli) {
    return 'linear-gradient(rgba(250,246,236,.42), rgba(250,246,236,.42)), ' + url('qianli') + ' center / cover no-repeat, #f6f2e7';
  }
  if (id === 'wood' && images.wood) {
    return 'linear-gradient(rgba(246,238,220,.42), rgba(246,238,220,.42)), ' + url('wood') + ' center / cover no-repeat, #d9c8a5';
  }
  return 'radial-gradient(circle at 24% 12%, rgba(255,255,255,.85), transparent 55%), radial-gradient(circle at 80% 88%, rgba(206,198,178,.5), transparent 55%), repeating-linear-gradient(0deg, rgba(110,100,80,.035) 0 1px, transparent 1px 4px), linear-gradient(160deg, #f8f4e9 0%, #f1ebdc 55%, #e8e0cc 100%)';
}

// ============================ AI 模型（走棋时调用 DSH 中已有的模型） ============================

function loadAiModel() {
  try {
    const raw = window.localStorage.getItem(AI_MODEL_KEY);
    if (raw) {
      const v = JSON.parse(raw);
      if (v && typeof v.provider === 'string' && v.provider && typeof v.model === 'string' && v.model) {
        return {
          provider: v.provider,
          providerName: typeof v.providerName === 'string' ? v.providerName : v.provider,
          model: v.model,
          name: typeof v.name === 'string' ? v.name : v.model,
        };
      }
    }
  } catch (_err) { /* ignore */ }
  return null;
}

function saveAiModel(value) {
  try {
    if (value) window.localStorage.setItem(AI_MODEL_KEY, JSON.stringify(value));
    else window.localStorage.removeItem(AI_MODEL_KEY);
  } catch (_err) { /* ignore */ }
}

function coordText(index) {
  return 'r' + rowOf(index) + 'c' + colOf(index);
}
function xqCoordText(index) { return 'r' + Math.floor(index / 9) + 'c' + (index % 9); }
function gmCoordText(index) { return 'r' + Math.floor(index / 15) + 'c' + (index % 15); }
function xiangqiPieceLabel(piece) {
  if (!piece) return '';
  return (piece.color === 'red' ? '红' : '黑') + (XQ_CHARS[piece.color] ? XQ_CHARS[piece.color][piece.type] : piece.type);
}
function xiangqiChar(piece) {
  if (!piece) return '';
  return XQ_CHARS[piece.color] ? (XQ_CHARS[piece.color][piece.type] || '') : '';
}
function gomokuCoord(index) {
  const r = Math.floor(index / 15);
  const c = index % 15;
  return String.fromCharCode(65 + c) + (r + 1);
}

// 只把已翻开的信息写进提示词：暗棋只显示“暗棋”，不透露颜色/种类
function buildAiPrompt(state, actions) {
  const lines = [];
  const aiColor = state.aiColor === 'red' ? '红方' : '黑方';
  lines.push('你在执' + aiColor + '，现在轮到你走棋。棋盘为 12 行 × 5 列（r0–r11 自上而下，c0–c4 自左向右）。');
  lines.push('每格标记：空=空位；暗棋=未翻开的暗棋（双方都看不到其颜色与种类）；红/黑+棋子名=已翻开的棋子。');
  lines.push('当前棋盘（仅含已翻开的信息）：');
  for (let r = 0; r < ROWS; r++) {
    const parts = [];
    for (let c = 0; c < COLS; c++) {
      const i = indexOf(r, c);
      const p = state.board[i];
      let t = '空';
      if (p) t = p.revealed ? (p.color === 'red' ? '红' : '黑') + pieceLabel(p.type) : '暗棋';
      if (CAMPS.has(i)) t += '[行营]';
      if (HQS.has(i)) t += '[大本营]';
      parts.push(t);
    }
    lines.push('r' + r + '：' + parts.join(' | '));
  }
  lines.push('棋盘要点：带[行营]的格子是安全区（其中的棋子不会被吃）；c=2 的铁路贯穿中线；中线 c=1、c=3 是山界，不能上下通过；c=0、c=2、c=4 可以通过。铁路直线可走任意步，工兵在铁路上可拐弯，都不能穿过棋子。');
  lines.push('规则：每回合可翻开一枚暗棋，或移动己方已翻开的棋子。大小：司令>军长>师长>旅长>团长>营长>连长>排长>工兵，同级同归于尽；炸弹与任何棋子同归于尽（包括军旗）；地雷、军旗不能移动；工兵挖雷存活，炸弹碰雷同归于尽，其他棋子碰雷被吃；吃掉对方军旗即胜。');
  lines.push('你的合法动作共 ' + actions.length + ' 个（只能选择一个编号）：');
  actions.forEach((a, idx) => {
    if (a.type === 'flip') {
      lines.push(idx + '. 翻开 ' + coordText(a.index));
    } else {
      const mover = state.board[a.from];
      const target = state.board[a.to];
      let targetText = '空位';
      if (target) {
        targetText = target.revealed
          ? (target.color === 'red' ? '红方' : '黑方') + pieceLabel(target.type) + '（已翻开）'
          : '暗棋（未翻开，种类未知）';
      }
      lines.push(idx + '. 移动己方' + pieceLabel(mover.type) + '：' + coordText(a.from) + ' → ' + coordText(a.to) + '（目标：' + targetText + '）');
    }
  });
  lines.push('只依据已翻开的棋子做决定，不要猜测暗棋。只输出合法 JSON，不要解释或代码块：{"action": 编号}');
  return lines.join('\n');
}

function buildXiangqiAiPrompt(state, actions) {
  const lines = [];
  const myColor = state.aiColor === 'red' ? 'red' : 'black';
  lines.push('这是中国象棋对局。你执' + (myColor === 'red' ? '红方' : '黑方') + '，现在轮到你走棋。棋盘 9 列 × 10 行（r0–r9 自上而下，c0–c8 自左向右）；上方是黑方，下方是红方，红方先手。');
  lines.push('棋子记号：红方用 帅仕相马车炮兵，黑方用 将士象马车炮卒。空位用 · 表示。');
  lines.push('当前棋盘：');
  for (let r = 0; r < 10; r++) {
    const parts = [];
    for (let c = 0; c < 9; c++) {
      const p = state.board[r * 9 + c];
      parts.push(p ? xiangqiChar(p) : '·');
    }
    lines.push('r' + r + ' ' + parts.join(' '));
  }
  lines.push('走法：车横竖任意格；马走日且不能别马腿；炮走如车但吃子须隔一个炮架；相/象走田不过河、象眼不能被占；仕/士九宫内斜走；帅/将九宫内横竖一格且不能与对方将帅无遮挡照面；兵/卒向前一格，过河后可横走不能后退。不能走出让己方将帅被攻击的棋。');
  lines.push('你的合法动作共 ' + actions.length + ' 个（只能选一个编号）：');
  actions.forEach((a, idx) => {
    const mover = state.board[a.from];
    const target = state.board[a.to];
    lines.push(idx + '. ' + xiangqiPieceLabel(mover) + ' ' + xqCoordText(a.from) + ' → ' + xqCoordText(a.to) + (target ? '，吃' + xiangqiPieceLabel(target) : ''));
  });
  lines.push('只输出合法 JSON，不要解释或代码块：{"action": 编号}');
  return lines.join('\n');
}

function buildGomokuAiPrompt(state, actions) {
  const lines = [];
  const myColor = state.aiColor === 'white' ? 'white' : 'black';
  lines.push('这是五子棋对局（15 路，无禁手，横竖斜先连五者胜）。你执' + (myColor === 'white' ? '白棋（○）' : '黑棋（●）') + '，现在轮到你落子。棋盘 15 列 × 15 行（r0–r14 自上而下，c0–c14 自左向右）。');
  lines.push('当前棋盘（●=黑，○=白，·=空）：');
  for (let r = 0; r < 15; r++) {
    const parts = [];
    for (let c = 0; c < 15; c++) {
      const p = state.board[r * 15 + c];
      parts.push(p ? (p.color === 'black' ? '●' : '○') : '·');
    }
    lines.push('r' + r + ' ' + parts.join(' '));
  }
  lines.push('你的合法落点共 ' + actions.length + ' 个（只能选一个编号；坐标为 列字母+行号，例如 A1 是左上角）：');
  actions.forEach((a, idx) => {
    lines.push(idx + '. ' + gomokuCoord(a.index) + ' (' + gmCoordText(a.index) + ')');
  });
  lines.push('只输出合法 JSON，不要解释或代码块：{"action": 编号}');
  return lines.join('\n');
}

function buildAiPromptForGame(gameId, state, actions) {
  if (gameId === 'xiangqi') return buildXiangqiAiPrompt(state, actions);
  if (gameId === 'gomoku') return buildGomokuAiPrompt(state, actions);
  return buildAiPrompt(state, actions);
}

function parseModelAction(text, count) {
  const s = String(text || '');
  let m = s.match(/"action"\s*:\s*"?(\d+)"?/i) || s.match(/\baction\b\s*[:=]\s*"?(\d+)"?/i);
  if (!m) {
    const t = s.replace(/```/g, '').trim();
    if (/^\d+$/.test(t)) m = [null, t];
  }
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isInteger(n) && n >= 0 && n < count ? n : null;
}

async function requestModelAction(state, aiModel, gameId) {
  const id = GAME_ADAPTERS[gameId] ? gameId : 'luzhanqi';
  const adapter = GAME_ADAPTERS[id];
  const actions = adapter.legalActions(state, 'ai');
  if (!actions.length) return null;
  const res = await fetch('/gongbing-siling/ai-move', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      provider: aiModel.provider,
      model: aiModel.model,
      system: AI_SYSTEM_PROMPT,
      prompt: buildAiPromptForGame(id, state, actions),
      maxTokens: 1200,
    }),
  });
  if (!res.ok) {
    let detail = 'HTTP ' + res.status;
    try {
      const payload = await res.json();
      if (payload && typeof payload.error === 'string' && payload.error) detail = payload.error;
    } catch (_err) { /* ignore */ }
    throw new Error(detail);
  }
  const payload = await res.json();
  const picked = parseModelAction(payload && payload.text, actions.length);
  if (picked === null) throw new Error('模型没有返回合法的动作编号');
  return actions[picked];
}

// 气泡台词
const LINES = {
  eat: ['漂亮！你的「{p}」归我啦！', '妙手，吃掉「{p}」！', '嘿嘿，这步不亏～', '「{p}」到手，继续！'],
  hurt: ['呜…我的「{p}」被吃了…', '哎呀，大意了！', '没关系，再来！'],
  trade: ['同归于尽，谁也不占便宜～', '两败俱伤，再来！'],
  bad: ['哎呀，被反杀了…', '这步冲动了！'],
  win: ['赢啦！这一局漂亮！', '拿下！承让承让～'],
  lose: ['这局算你厉害，再来一盘！', '不服，下把再战！'],
};

function linePick(lines, seed, piece) {
  if (!lines || !lines.length) return '';
  const i = ((seed % lines.length) + lines.length) % lines.length;
  return String(lines[i]).replace(/\{p\}/g, piece || '棋子');
}

function computeBubbles(game) {
  const out = { player: '', ai: '' };
  if (!game) return out;
  const events = game.events || [];

  if (game.over) {
    const seed = game.ply * 17 + 3;
    if (game.winner === 'player') {
      out.player = linePick(LINES.win, seed);
      out.ai = linePick(LINES.lose, seed + 5);
    } else if (game.winner === 'ai') {
      out.ai = linePick(LINES.win, seed);
      out.player = linePick(LINES.lose, seed + 5);
    } else {
      out.player = '和棋，再来一局？';
      out.ai = '和棋，棋逢对手。';
    }
    return out;
  }

  if (game.turn === 'ai') out.ai = '正在深度思考...';

  for (const ev of events) {
    if (ev.type !== 'move' || !ev.defender) continue;
    const actor = ev.side;
    const other = actor === 'player' ? 'ai' : 'player';
    const seed = game.ply * 13 + 7;
    if (ev.combat === 'attacker-wins') {
      if (!out[actor]) out[actor] = linePick(LINES.eat, seed, pieceLabel(ev.defender.type));
      if (!out[other]) out[other] = linePick(LINES.hurt, seed + 3, pieceLabel(ev.defender.type));
    } else if (ev.combat === 'defender-wins') {
      if (!out[actor]) out[actor] = linePick(LINES.bad, seed, pieceLabel(ev.attacker.type));
    } else if (ev.combat === 'trade') {
      if (!out[actor]) out[actor] = linePick(LINES.trade, seed, pieceLabel(ev.attacker.type));
      if (!out[other]) out[other] = linePick(LINES.trade, seed + 2, pieceLabel(ev.defender.type));
    }
  }
  return out;
}

const LEGEND_ITEMS = [
  ['gbs-lgi-rail', '', '铁路', '双轨 · 直线远行 · 工兵可拐弯'],
  ['gbs-lgi-road', '', '公路', '相邻一步'],
  ['gbs-lgi-camp', '行营', '行营', '安全区 · 不会被吃'],
  ['gbs-lgi-hq', '大本营', '大本营', '本作按普通点'],
  ['gbs-lgi-band', '前线', '前线', '中线可通行'],
  ['gbs-lgi-mountain', '山界', '山界', '中线不可通行'],
];

const CSS = `
.gbs-page { position: relative; height: 100%; box-sizing: border-box; padding: 10px clamp(14px, 3vw, 36px) 12px; display: flex; justify-content: center; overflow: hidden; color: var(--dsw-alias-label-primary, #1f2328); }
.gbs-inner { width: 100%; max-width: 1180px; height: 100%; min-height: 0; display: flex; flex-direction: column; gap: 8px; }
.gbs-header { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.gbs-title { margin: 0; font-size: 18px; font-weight: 650; display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.gbs-subtitle { font-size: 11px; font-weight: 400; color: var(--dsw-alias-label-secondary, #6b7280); }
.gbs-actions { display: flex; gap: 6px; flex-wrap: wrap; }
.gbs-btn { appearance: none; border: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.35)); background: transparent; color: inherit; padding: 5px 12px; border-radius: 7px; font-size: 12px; line-height: 1.2; cursor: pointer; font-family: inherit; }
.gbs-btn:hover { background: rgba(127,127,127,.12); }
.gbs-btn:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, #4176e6); outline-offset: 2px; }
.gbs-btn-primary { background: var(--dsw-alias-state-business-primary, #4176e6); color: var(--dsw-alias-label-on-color, #fff); border-color: transparent; }
.gbs-btn-primary:hover { background: var(--dsw-alias-state-business-primary, #4176e6); filter: brightness(1.06); }
.gbs-btn-block { width: 100%; margin-top: 6px; }
.gbs-status { flex: none; min-height: 20px; display: flex; align-items: center; gap: 4px 14px; flex-wrap: wrap; font-size: 13px; }
.gbs-result { font-weight: 650; }
.gbs-turn { font-weight: 600; }
.gbs-last { color: var(--dsw-alias-label-secondary, #6b7280); font-size: 12px; }
.gbs-main { flex: 1 1 auto; min-height: 0; min-width: 0; display: flex; gap: 12px; align-items: stretch; justify-content: center; }
.gbs-center { flex: 1 1 0; min-width: 0; min-height: 0; display: flex; }
.gbs-arena { flex: 1 1 auto; min-width: 0; min-height: 0; display: flex; gap: 10px; align-items: stretch; justify-content: center; }
.gbs-board-frame { flex: 1 1 0; min-width: 0; min-height: 0; display: flex; align-items: center; justify-content: center; }
.gbs-board { flex: none; padding: 8px; border-radius: 12px; border: 1px solid #b3a98f; background: radial-gradient(circle at 24% 12%, rgba(255,255,255,.85), transparent 55%), radial-gradient(circle at 80% 88%, rgba(206,198,178,.5), transparent 55%), repeating-linear-gradient(0deg, rgba(110,100,80,.035) 0 1px, transparent 1px 4px), linear-gradient(160deg, #f8f4e9 0%, #f1ebdc 55%, #e8e0cc 100%); box-shadow: 0 10px 26px rgba(60,50,30,.2), inset 0 0 0 1px rgba(255,255,255,.55); }
.gbs-grid { position: relative; display: grid; }
.gbs-lines { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.gbs-frame { fill: none; stroke: #2f3632; stroke-width: 5; }
.gbs-road { stroke: #5a665f; stroke-width: 3.2; stroke-linecap: round; }
.gbs-rail-outer { stroke: #141a17; stroke-width: 13; stroke-linecap: round; }
.gbs-rail-inner { stroke: #f5eedb; stroke-width: 8.4; stroke-linecap: butt; }
.gbs-rail-ties { stroke: #141a17; stroke-width: 8.4; stroke-dasharray: 3.4 7.2; stroke-linecap: butt; }
.gbs-hq { fill: #e0ad5b; stroke: #6e4a12; stroke-width: 3; }
.gbs-hq-label { fill: #3a280a; font-size: 14px; font-weight: 700; font-family: ${BOARD_FONT}; }
.gbs-camp { fill: #f3dea2; stroke: #6f4d12; stroke-width: 4.4; }
.gbs-camp-label { fill: #523606; font-size: 19px; font-weight: 700; font-family: ${BOARD_FONT}; }
.gbs-dot { fill: #1d2521; }
.gbs-band-box { fill: #f7e2c4; stroke: #a14529; stroke-width: 3; }
.gbs-band-circle { fill: #40564d; stroke: #0d1512; stroke-width: 3.2; }
.gbs-band-text { fill: #7a2d1c; font-size: 16px; font-weight: 700; font-family: ${BOARD_FONT}; }
.gbs-band-sub { fill: #7a2d1c; font-size: 8.6px; font-weight: 600; font-family: ${BOARD_FONT}; }
.gbs-band-text-light { fill: #f7f0df; font-size: 14.5px; font-weight: 700; font-family: ${BOARD_FONT}; }
.gbs-band-sub-light { fill: #e8dcc2; font-size: 7.9px; font-weight: 600; font-family: ${BOARD_FONT}; }
.gbs-band { pointer-events: none; }
.gbs-role-col { position: relative; flex: 0 0 auto; width: clamp(124px, 12vw, 192px); min-width: 0; display: flex; flex-direction: column; justify-content: center; align-items: center; }
.gbs-role-inner { position: relative; width: 100%; display: flex; flex-direction: column; align-items: center; gap: 4px; }
.gbs-lookcard { position: relative; width: 100%; aspect-ratio: 9 / 16; border-radius: 14px; overflow: hidden; border: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.3)); background: #f6f2e7; box-shadow: 0 10px 24px rgba(0,0,0,.22); }
.gbs-talking .gbs-lookcard { border-color: var(--dsw-alias-state-business-primary, #4176e6); box-shadow: 0 10px 26px rgba(0,0,0,.26), 0 0 0 1px var(--dsw-alias-state-business-primary, #4176e6); }
.gbs-avatar { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; user-select: none; }
.gbs-role-name { font-size: 11px; color: var(--dsw-alias-label-secondary, #6b7280); white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.gbs-bubble-wrap { position: absolute; bottom: calc(100% + 2px); left: 50%; transform: translateX(-50%); z-index: 2; width: max-content; max-width: 160px; display: flex; justify-content: center; pointer-events: none; }
.gbs-bubble { position: relative; width: max-content; max-width: 160px; box-sizing: border-box; background: var(--dsw-alias-card-fill, #fff); color: var(--dsw-alias-label-primary, #1f2328); border: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.25)); border-radius: 12px; padding: 6px 9px; font-size: 11px; line-height: 1.45; text-align: left; box-shadow: 0 4px 12px rgba(0,0,0,.12); animation: gbs-pop .22s ease-out; word-break: break-word; }
.gbs-bubble::after { content: ''; position: absolute; bottom: -5px; left: 50%; margin-left: -5px; width: 9px; height: 9px; background: var(--dsw-alias-card-fill, #fff); border-right: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.25)); border-bottom: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.25)); transform: rotate(45deg); }
.gbs-cell { position: relative; z-index: 1; appearance: none; border: 0; background: transparent; padding: 2px; display: flex; align-items: center; justify-content: center; font-family: inherit; cursor: default; box-sizing: border-box; }
.gbs-clickable { cursor: pointer; }
.gbs-cell:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, #4176e6); outline-offset: -2px; border-radius: 6px; }
.gbs-tile { width: calc(var(--gbs-cell, 60px) * 0.84); height: calc(var(--gbs-row, 35px) * 0.80); box-sizing: border-box; border-radius: calc(var(--gbs-cell, 60px) * 0.10); display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: clamp(9px, min(calc(var(--gbs-cell, 60px) * 0.28), calc(var(--gbs-row, 35px) * 0.50)), 20px); letter-spacing: .02em; line-height: 1; white-space: nowrap; user-select: none; box-shadow: 0 1px 2px rgba(40, 25, 5, .35); }
.gbs-red { background: linear-gradient(#fffaf0, #f6e9d2); border: 2px solid #b3261e; color: #b3261e; }
.gbs-black { background: linear-gradient(#fffaf0, #f6e9d2); border: 2px solid #2c3230; color: #2c3230; }
.gbs-hidden { background: repeating-linear-gradient(45deg, #3a4340, #3a4340 6px, #303836 6px, #303836 12px); border: 2px solid #232a28; color: #e8e3d3; font-size: clamp(10px, min(calc(var(--gbs-cell, 60px) * 0.30), calc(var(--gbs-row, 35px) * 0.54)), 20px); }
.gbs-selected .gbs-tile { outline: 3px solid #d4a017; outline-offset: 1px; }
.gbs-target .gbs-tile { outline: 3px solid #2e7d32; outline-offset: 1px; }
.gbs-hint { width: calc(min(var(--gbs-cell, 60px), var(--gbs-row, 35px)) * 0.34); height: calc(min(var(--gbs-cell, 60px), var(--gbs-row, 35px)) * 0.34); border-radius: 50%; background: #2e7d32; box-shadow: 0 0 0 4px rgba(46, 125, 50, .25); }
.gbs-side { flex: 0 1 auto; width: clamp(200px, 24%, 272px); min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 8px; padding-right: 2px; }
.gbs-card { background: var(--dsw-alias-card-fill, rgba(127, 127, 127, .06)); border: 1px solid var(--dsw-alias-border-secondary, rgba(127, 127, 127, .2)); border-radius: 10px; padding: 9px 12px; }
.gbs-card-title { font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-secondary, #6b7280); margin-bottom: 5px; letter-spacing: .04em; }
.gbs-card-title-strong { font-size: 12.5px; color: var(--dsw-alias-label-primary, #1f2328); }
.gbs-kv { display: flex; justify-content: space-between; gap: 10px; font-size: 12.5px; padding: 2px 0; }
.gbs-msg { font-size: 12.5px; line-height: 1.5; }
.gbs-tips { font-size: 11.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary, #6b7280); }
.gbs-role-line { display: flex; align-items: center; gap: 6px; font-size: 12.5px; padding: 2px 0; }
.gbs-role-mini { flex: none; width: 28px; height: 42px; display: inline-flex; align-items: center; justify-content: center; border-radius: 5px; overflow: hidden; background: rgba(127,127,127,.12); }
.gbs-role-mini img { width: 100%; height: 100%; object-fit: cover; display: block; }
.gbs-legend { display: flex; flex-direction: column; gap: 5px; }
.gbs-legend-row { display: flex; align-items: center; gap: 8px; }
.gbs-legend-text { display: flex; flex-direction: column; line-height: 1.25; min-width: 0; }
.gbs-legend-text b { font-weight: 600; font-size: 12px; color: var(--dsw-alias-label-primary, #1f2328); }
.gbs-legend-text em { font-style: normal; font-size: 10.5px; color: var(--dsw-alias-label-secondary, #6b7280); }
.gbs-lgi { flex: none; display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; width: 46px; height: 26px; border-radius: 5px; background: #f7f2e7; border: 1px solid #cfc5ae; color: #3f4440; font-size: 10px; font-weight: 700; }
.gbs-lgi-rail { background: linear-gradient(#141a17 0 4px, transparent 4px calc(100% - 4px), #141a17 calc(100% - 4px)), repeating-linear-gradient(90deg, #f5eedb 0 4px, #141a17 4px 7px); border-color: transparent; }
.gbs-lgi-road { background: linear-gradient(transparent 0 11px, #5a665f 11px 14px, transparent 14px); border-color: transparent; }
.gbs-lgi-hq { background: #e0ad5b; border: 2px solid #6e4a12; color: #3a280a; font-size: 9px; }
.gbs-lgi-camp { border-radius: 50%; border: 3px solid #6f4d12; background: #f3dea2; color: #523606; font-size: 9.5px; }
.gbs-lgi-band { border: 3px solid #a14529; background: #f7e2c4; color: #7a2d1c; font-size: 9.5px; width: 40px; }
.gbs-lgi-mountain { border-radius: 50%; border: 3px solid #0d1512; background: #40564d; color: #f7f0df; font-size: 9.5px; width: 40px; }
.gbs-modal { position: absolute; inset: 0; z-index: 80; background: rgba(10, 10, 10, .5); display: flex; align-items: center; justify-content: center; padding: 24px; }
.gbs-modal-card { width: min(100%, 580px); max-height: 84%; overflow: auto; box-sizing: border-box; background: var(--dsw-alias-card-fill, #fff); border: 1px solid var(--dsw-alias-border-secondary, rgba(127, 127, 127, .25)); border-radius: 14px; padding: 16px 20px; box-shadow: 0 20px 60px rgba(0, 0, 0, .35); color: var(--dsw-alias-label-primary, #1f2328); }
.gbs-modal-wide { width: min(100%, 780px); }
.gbs-modal-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 6px; }
.gbs-modal-head h2 { margin: 0; font-size: 16px; }
.gbs-modal-list { margin: 0; padding-left: 18px; font-size: 13px; line-height: 1.7; }
.gbs-modal-list li { margin: 3px 0; }
.gbs-tabs { display: flex; gap: 6px; margin: 4px 0 8px; flex-wrap: wrap; }
.gbs-tab { appearance: none; border: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.3)); background: transparent; color: inherit; padding: 5px 12px; border-radius: 999px; font-size: 12px; cursor: pointer; font-family: inherit; }
.gbs-tab:hover { background: rgba(127,127,127,.12); }
.gbs-tab-active { background: var(--dsw-alias-state-business-primary, #4176e6); color: var(--dsw-alias-label-on-color, #fff); border-color: transparent; }
.gbs-chip-row { display: flex; flex-wrap: wrap; gap: 5px; }
.gbs-chip { appearance: none; border: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.3)); background: transparent; color: inherit; padding: 4px 9px; border-radius: 999px; font-size: 11px; line-height: 1.2; cursor: pointer; font-family: inherit; }
.gbs-chip:hover { background: rgba(127,127,127,.12); }
.gbs-chip:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, #4176e6); outline-offset: 2px; }
.gbs-chip-active { background: var(--dsw-alias-state-business-primary, #4176e6); color: var(--dsw-alias-label-on-color, #fff); border-color: transparent; }
.gbs-char-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(108px, 1fr)); gap: 8px; margin: 8px 0; }
.gbs-char-card { appearance: none; border: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.25)); background: transparent; color: inherit; border-radius: 10px; padding: 5px; cursor: pointer; font-family: inherit; display: flex; flex-direction: column; align-items: center; gap: 4px; min-width: 0; }
.gbs-char-card:hover { background: rgba(127,127,127,.1); }
.gbs-char-card-active { border-color: var(--dsw-alias-state-business-primary, #4176e6); box-shadow: 0 0 0 1px var(--dsw-alias-state-business-primary, #4176e6); }
.gbs-char-thumb { width: 100%; aspect-ratio: 9 / 16; overflow: hidden; border-radius: 7px; background: #f6f2e7; display: block; }
.gbs-char-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.gbs-char-card-name { font-size: 11px; font-weight: 600; text-align: center; white-space: nowrap; }
.gbs-credit { font-size: 10.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary, #6b7280); margin-top: 8px; }
.gbs-credit a { color: inherit; text-decoration: underline; }
.gbs-model-group { margin: 6px 0 2px; }
.gbs-model-group-title { font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-secondary, #6b7280); margin: 6px 0 2px; }
.gbs-model-item { appearance: none; width: 100%; box-sizing: border-box; text-align: left; border: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.25)); background: transparent; color: inherit; border-radius: 9px; padding: 7px 10px; margin: 4px 0; cursor: pointer; font-family: inherit; display: flex; flex-direction: column; gap: 2px; }
.gbs-model-item:hover { background: rgba(127,127,127,.1); }
.gbs-model-item-active { border-color: var(--dsw-alias-state-business-primary, #4176e6); box-shadow: 0 0 0 1px var(--dsw-alias-state-business-primary, #4176e6); }
.gbs-model-name { font-size: 12.5px; font-weight: 600; }
.gbs-model-desc { font-size: 10.5px; color: var(--dsw-alias-label-secondary, #6b7280); word-break: break-word; }
.gbs-model-actions { display: flex; gap: 6px; margin-top: 10px; }
.gbs-ai-warn { font-size: 11px; line-height: 1.5; color: var(--dsw-alias-state-warning-primary, #b45309); margin-top: 6px; word-break: break-word; }
.gbs-btn:disabled { opacity: .55; cursor: default; }
.gbs-online-wrap { flex: 1 1 auto; min-height: 0; overflow: auto; display: flex; align-items: flex-start; justify-content: center; padding: clamp(12px, 5vh, 42px) 12px; }
.gbs-online-card { width: min(100%, 560px); box-sizing: border-box; background: var(--dsw-alias-card-fill, #fff); color: var(--dsw-alias-label-primary, #1f2328); border: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.25)); border-radius: 16px; padding: 20px 22px; box-shadow: 0 14px 40px rgba(0,0,0,.18); display: flex; flex-direction: column; gap: 6px; }
.gbs-online-title { margin: 0 0 4px; font-size: 18px; font-weight: 650; }
.gbs-field { display: flex; flex-direction: column; gap: 4px; font-size: 11px; color: var(--dsw-alias-label-secondary, #6b7280); margin-top: 6px; }
.gbs-input { width: 100%; box-sizing: border-box; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.35)); background: transparent; color: inherit; font-family: inherit; font-size: 13px; outline: none; }
.gbs-input:focus { border-color: var(--dsw-alias-state-business-primary, #4176e6); box-shadow: 0 0 0 2px rgba(65,118,230,.2); }
.gbs-online-actions { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; align-items: center; }
.gbs-online-actions .gbs-btn { padding: 8px 16px; font-size: 13px; }
.gbs-online-sep { margin: 12px 0 4px; font-size: 11px; color: var(--dsw-alias-label-secondary, #6b7280); }
.gbs-online-join { display: flex; gap: 8px; align-items: center; }
.gbs-online-join .gbs-input { flex: 1 1 auto; min-width: 0; text-transform: uppercase; letter-spacing: .08em; }
.gbs-online-error { margin: 8px 0 2px; padding: 8px 10px; border-radius: 8px; font-size: 12px; line-height: 1.5; word-break: break-word; color: var(--dsw-alias-state-warning-primary, #b45309); background: rgba(180, 83, 9, .08); border: 1px solid rgba(180, 83, 9, .22); }
.gbs-room-code { font-family: 'Consolas', 'Courier New', monospace; font-size: 34px; font-weight: 700; letter-spacing: .16em; text-align: center; margin: 12px 0 6px; padding: 8px 10px; border-radius: 10px; background: rgba(127,127,127,.08); user-select: all; }
.gbs-gametabs { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 4px 2px 0; flex: 0 0 auto; }
.gbs-gametab { appearance: none; border: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.3)); background: var(--dsw-alias-card-fill, #fff); color: var(--dsw-alias-label-primary, #1f2328); border-radius: 999px; padding: 5px 14px; font-size: 12px; font-family: inherit; cursor: pointer; transition: background .15s, color .15s, border-color .15s; }
.gbs-gametab:hover { border-color: var(--dsw-alias-state-business-primary, #4176e6); }
.gbs-gametab-active { background: var(--dsw-alias-state-business-primary, #4176e6); border-color: transparent; color: #fff; font-weight: 600; }
.gbs-gamepick { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
.gbs-gamepick-btn { appearance: none; border: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.3)); background: transparent; color: inherit; border-radius: 999px; padding: 5px 14px; font-size: 12px; font-family: inherit; cursor: pointer; }
.gbs-gamepick-active { background: var(--dsw-alias-state-business-primary, #4176e6); border-color: transparent; color: #fff; font-weight: 600; }
.gbs-board-xq, .gbs-board-gm { padding: 6px; }
.gbs-xq, .gbs-gm { position: relative; margin: 0 auto; }
.gbs-xq-svg, .gbs-gm-svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
.gbs-xq-line { stroke: rgba(58,45,34,.78); stroke-width: 2.2; }
.gbs-xq-border { fill: none; stroke: rgba(58,45,34,.85); stroke-width: 4; }
.gbs-xq-river { font-family: 'Microsoft YaHei', 'PingFang SC', 'SimSun', serif; font-size: 44px; fill: rgba(58,45,34,.5); font-weight: 600; letter-spacing: 8px; }
.gbs-xq-cell, .gbs-gm-cell { position: absolute; transform: translate(-50%, -50%); display: flex; align-items: center; justify-content: center; padding: 0; margin: 0; border: 0; background: transparent; appearance: none; cursor: default; z-index: 1; border-radius: 50%; font-family: 'Microsoft YaHei', 'PingFang SC', 'SimSun', serif; }
.gbs-xq-clickable, .gbs-gm-clickable { cursor: pointer; }
.gbs-xq-piece { box-sizing: border-box; display: flex; align-items: center; justify-content: center; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #fffdf5, #efe1c2); font-weight: 700; box-shadow: 0 2px 4px rgba(0,0,0,.32); border: 2px solid currentColor; line-height: 1; }
.gbs-xq-red { color: #b3261e; }
.gbs-xq-black { color: #1f2523; }
.gbs-xq-selected .gbs-xq-piece { box-shadow: 0 0 0 4px rgba(212,160,23,.9), 0 2px 4px rgba(0,0,0,.32); }
.gbs-xq-target .gbs-xq-piece { box-shadow: 0 0 0 4px rgba(46,125,50,.85), 0 2px 4px rgba(0,0,0,.32); }
.gbs-xq-hint { border-radius: 50%; background: rgba(46,125,50,.8); box-shadow: 0 0 0 3px rgba(46,125,50,.25); }
.gbs-gm-line { stroke: rgba(40,34,28,.72); stroke-width: 2; }
.gbs-gm-border { fill: none; stroke: rgba(40,34,28,.82); stroke-width: 3; }
.gbs-gm-star { fill: rgba(40,34,28,.8); }
.gbs-gm-stone { box-sizing: border-box; display: block; border-radius: 50%; box-shadow: 0 2px 4px rgba(0,0,0,.4); }
.gbs-gm-black { background: radial-gradient(circle at 35% 30%, #5a5a5a, #161616 65%, #000); }
.gbs-gm-white { background: radial-gradient(circle at 35% 30%, #ffffff, #e7e1d3 70%, #c9c1b0); border: 1px solid rgba(0,0,0,.28); }
@keyframes gbs-pop { 0% { transform: scale(.9); opacity: .4; } 100% { transform: scale(1); opacity: 1; } }
@media (max-width: 900px) {
  .gbs-main { flex-direction: column; gap: 8px; align-items: stretch; }
  .gbs-side { width: 100%; max-height: 30%; flex: 0 0 auto; }
}
@media (max-width: 720px) {
  .gbs-page { padding: 8px 12px 10px; }
  .gbs-role-col { width: clamp(90px, 22vw, 128px); }
  .gbs-bubble { max-width: 120px; font-size: 10.5px; }
}
@media (prefers-reduced-motion: reduce) {
  .gbs-bubble { animation: none; }
}
`;

function GameIcon({ size = 18 } = {}) {
  return h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
    stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
    'aria-hidden': true, style: { display: 'block' },
  },
  h('path', { d: 'M6 21V3.5' }),
  h('path', { d: 'M6 4h12l-2.8 3.7L18 11H6' }),
  h('path', { d: 'M3.5 21h7' }));
}

function pieceLabel(type) {
  return PIECE_INFO[type] ? PIECE_INFO[type].label : type;
}

function ownerName(state, color) {
  if (state.playerColor === null) return color === 'red' ? '红方' : '黑方';
  return color === state.playerColor ? '你' : 'AI';
}

function describeEvent(state, ev) {
  if (ev.type === 'flip') {
    const who = ev.side === 'player' ? '你' : 'AI';
    const color = ev.piece.color === 'red' ? '红方' : '黑方';
    const text = `${who}翻开了${color}「${pieceLabel(ev.piece.type)}」`;
    if (ev.side === 'player' && state.ply === 1) return `${text}，你的阵营是${color}`;
    return text;
  }
  if (ev.type === 'move') {
    const who = ownerName(state, ev.attacker.color);
    const a = pieceLabel(ev.attacker.type);
    if (!ev.defender) return `${who}的「${a}」走了一步`;
    const dWho = ownerName(state, ev.defender.color);
    const d = pieceLabel(ev.defender.type);
    if (ev.combat === 'attacker-wins') return `${who}的「${a}」吃掉了${dWho}的「${d}」`;
    if (ev.combat === 'defender-wins') return `${who}的「${a}」撞上${dWho}的「${d}」，被吃掉了`;
    if (ev.combat === 'trade') return `${who}的「${a}」与${dWho}的「${d}」同归于尽`;
    if (ev.combat === 'flag') return `${who}的「${a}」夺得${dWho}的军旗！`;
    return `${who}的「${a}」移动了`;
  }
  if (ev.type === 'no-moves') return `${ev.side === 'player' ? '你' : 'AI'}没有可走的棋`;
  return '';
}

function describeXiangqiEvent(state, ev, names) {
  if (!ev || ev.type !== 'move') return '';
  const n = names || { player: '你', ai: '对手' };
  const who = n[ev.side] || '';
  const other = n[ev.side === 'player' ? 'ai' : 'player'] || '';
  const mover = ev.piece ? xiangqiChar(ev.piece) : '';
  let text = who + '的「' + mover + '」从 ' + xqCoordText(ev.from) + ' 走到 ' + xqCoordText(ev.to);
  if (ev.captured) text += '，吃掉了' + other + '的「' + xiangqiChar(ev.captured) + '」';
  return text;
}

function describeGomokuEvent(state, ev, names) {
  if (!ev || ev.type !== 'place') return '';
  const n = names || { player: '你', ai: '对手' };
  return (n[ev.side] || '') + '在 ' + gomokuCoord(ev.index) + ' 落下' + (ev.color === 'black' ? '黑子' : '白子');
}

function describeGameEvent(gameId, state, ev, names) {
  if (gameId === 'xiangqi') return describeXiangqiEvent(state, ev, names);
  if (gameId === 'gomoku') return describeGomokuEvent(state, ev, names);
  return describeEvent(state, ev);
}

function computeGameBubbles(gameId, game) {
  if (gameId === 'luzhanqi') return computeBubbles(game);
  const out = { player: '', ai: '' };
  if (!game) return out;
  if (game.over) {
    const seed = (game.ply || 0) * 17 + 3;
    if (game.winner === 'player') {
      out.player = linePick(LINES.win, seed);
      out.ai = linePick(LINES.lose, seed + 5);
    } else if (game.winner === 'ai') {
      out.ai = linePick(LINES.win, seed);
      out.player = linePick(LINES.lose, seed + 5);
    } else {
      out.player = '和棋，再来一局？';
      out.ai = '和棋，棋逢对手。';
    }
    return out;
  }
  if (game.turn === 'ai') out.ai = '正在深度思考...';
  for (const ev of game.events || []) {
    const side = ev.side === 'player' || ev.side === 'ai' ? ev.side : null;
    if (side && !out[side]) {
      const text = describeGameEvent(gameId, game, ev);
      if (text) out[side] = text;
    }
  }
  return out;
}

/** 公开视角映射（象棋 / 五子棋是明棋；座位视角映射同工兵司令团的约定）。 */
function mapPerfectInfoView(gameId, view, room) {
  const seat = room && room.role === 'player' ? room.seat : null;
  const isPlayer = !!seat;
  const otherSeat = seat === 'A' ? 'B' : 'A';
  const actorLocal = (evSide) => {
    const actorSeat = evSide === 'player' ? 'A' : 'B';
    if (!isPlayer) return evSide;
    return actorSeat === seat ? 'player' : 'ai';
  };
  const board = (view.board || []).map((p) => {
    if (!p) return null;
    if (gameId === 'xiangqi') return { type: p.type, color: p.color };
    if (gameId === 'gomoku') return { color: p.color };
    return null;
  });
  const events = (view.events || []).map((ev) => ({ ...ev, side: actorLocal(ev.side) }));
  const colors = view.colors || {};
  const playerColor = isPlayer ? (colors[seat] || null) : (colors.A || null);
  const aiColor = isPlayer ? (colors[otherSeat] || null) : (colors.B || null);
  const turn = !isPlayer ? 'ai' : (view.turnSeat === seat ? 'player' : 'ai');
  let winner = null;
  if (view.winner) {
    if (!isPlayer) winner = view.winner === 'A' ? 'player' : 'ai';
    else winner = view.winner === seat ? 'player' : 'ai';
  }
  return { game: gameId, board, turn, playerColor, aiColor, over: !!view.over, winner, ply: view.ply || 0, events };
}

function mapOnlineViewForGame(gameId, view, room) {
  if (gameId === 'xiangqi' || gameId === 'gomoku') return mapPerfectInfoView(gameId, view, room);
  return mapOnlineView(view, room);
}

function loadGameId() {
  try {
    const id = window.localStorage.getItem(GAME_ID_KEY);
    return GAME_ADAPTERS[id] ? id : DEFAULT_GAME_ID;
  } catch (_err) { return DEFAULT_GAME_ID; }
}

function saveGameId(gameId) {
  try { window.localStorage.setItem(GAME_ID_KEY, GAME_ADAPTERS[gameId] ? gameId : DEFAULT_GAME_ID); } catch (_err) { /* ignore */ }
}

function validSavedGame(gameId, g) {
  if (!g || typeof g !== 'object' || !Array.isArray(g.board)) return false;
  if (!GAME_ADAPTERS[gameId]) return false;
  if (gameId === 'luzhanqi') {
    if (g.board.length !== CELLS) return false;
    if (g.board.some((p) => p !== null && (typeof p !== 'object' || !PIECE_INFO[p.type] || (p.color !== 'red' && p.color !== 'black') || typeof p.revealed !== 'boolean'))) return false;
  } else if (gameId === 'xiangqi') {
    if (g.board.length !== 90) return false;
    if (g.board.some((p) => p !== null && (typeof p !== 'object' || !p.type || (p.color !== 'red' && p.color !== 'black')))) return false;
  } else if (gameId === 'gomoku') {
    if (g.board.length !== 225) return false;
    if (g.board.some((p) => p !== null && (typeof p !== 'object' || (p.color !== 'black' && p.color !== 'white')))) return false;
  }
  if (typeof g.turn !== 'string' || typeof g.over !== 'boolean') return false;
  if (!Array.isArray(g.events)) g.events = [];
  if (typeof g.ply !== 'number') g.ply = 0;
  if (typeof g.winner === 'undefined') g.winner = null;
  return true;
}

function loadSavedGameFor(gameId) {
  try {
    const raw = window.localStorage.getItem(gameSaveKey(gameId));
    if (raw) {
      const data = JSON.parse(raw);
      const g = data && data.v === 2 ? data.game : null;
      if (validSavedGame(gameId, g)) return g;
    }
    if (gameId === 'luzhanqi') {
      const legacy = window.localStorage.getItem(LEGACY_SAVE_KEY);
      if (legacy) {
        const data = JSON.parse(legacy);
        const g = data && data.v === 1 ? data.game : null;
        if (validSavedGame('luzhanqi', g)) return g;
      }
    }
    return null;
  } catch (_err) {
    return null;
  }
}

function saveGameFor(gameId, game) {
  try {
    window.localStorage.setItem(gameSaveKey(gameId), JSON.stringify({ v: 2, game }));
  } catch (_err) { /* ignore */ }
}

function BoardLines() {
  return h('svg', {
    className: 'gbs-lines',
    viewBox: `0 0 ${VIEW_W} ${VIEW_H}`,
    preserveAspectRatio: 'none',
    'aria-hidden': true,
  }, BOARD_BACKGROUND);
}

function XiangqiBackLines() {
  const kids = [];
  kids.push(h('rect', { key: 'xq-border', x: 22, y: 22, width: 856, height: 956, rx: 6, className: 'gbs-xq-border' }));
  for (let r = 0; r < 10; r++) {
    kids.push(h('line', { key: 'xqh' + r, x1: 50, y1: 50 + r * 100, x2: 850, y2: 50 + r * 100, className: 'gbs-xq-line' }));
  }
  for (let c = 0; c < 9; c++) {
    const x = 50 + c * 100;
    if (c === 0 || c === 8) {
      kids.push(h('line', { key: 'xqv' + c, x1: x, y1: 50, x2: x, y2: 950, className: 'gbs-xq-line' }));
    } else {
      kids.push(h('line', { key: 'xqvt' + c, x1: x, y1: 50, x2: x, y2: 450, className: 'gbs-xq-line' }));
      kids.push(h('line', { key: 'xqvb' + c, x1: x, y1: 550, x2: x, y2: 950, className: 'gbs-xq-line' }));
    }
  }
  kids.push(h('line', { key: 'xq-p1', x1: 350, y1: 50, x2: 550, y2: 250, className: 'gbs-xq-line' }));
  kids.push(h('line', { key: 'xq-p2', x1: 550, y1: 50, x2: 350, y2: 250, className: 'gbs-xq-line' }));
  kids.push(h('line', { key: 'xq-p3', x1: 350, y1: 750, x2: 550, y2: 950, className: 'gbs-xq-line' }));
  kids.push(h('line', { key: 'xq-p4', x1: 550, y1: 750, x2: 350, y2: 950, className: 'gbs-xq-line' }));
  kids.push(h('text', { key: 'xq-river-l', x: 238, y: 514, textAnchor: 'middle', className: 'gbs-xq-river' }, '楚 河'));
  kids.push(h('text', { key: 'xq-river-r', x: 662, y: 514, textAnchor: 'middle', className: 'gbs-xq-river' }, '汉 界'));
  return h('svg', { className: 'gbs-xq-svg', viewBox: '0 0 900 1000', preserveAspectRatio: 'none', 'aria-hidden': true }, kids);
}

function GomokuBackLines() {
  const kids = [];
  for (let i = 0; i < 15; i++) {
    const p = 50 + i * 100;
    kids.push(h('line', { key: 'gmh' + i, x1: 50, y1: p, x2: 1450, y2: p, className: 'gbs-gm-line' }));
    kids.push(h('line', { key: 'gmv' + i, x1: p, y1: 50, x2: p, y2: 1450, className: 'gbs-gm-line' }));
  }
  kids.push(h('rect', { key: 'gm-border', x: 26, y: 26, width: 1448, height: 1448, rx: 8, className: 'gbs-gm-border' }));
  for (const [r, c] of [[3, 3], [3, 11], [11, 3], [11, 11], [7, 7]]) {
    kids.push(h('circle', { key: 'gms' + r + '-' + c, cx: 50 + c * 100, cy: 50 + r * 100, r: 13, className: 'gbs-gm-star' }));
  }
  return h('svg', { className: 'gbs-gm-svg', viewBox: '0 0 1500 1500', preserveAspectRatio: 'none', 'aria-hidden': true }, kids);
}

function initialCell() {
  try {
    if (typeof window !== 'undefined' && window.innerWidth && window.innerHeight) {
      const byW = (window.innerWidth - 620) / COLS;
      const byH = ((window.innerHeight - 170) * UNIT) / VIEW_H;
      return Math.max(24, Math.min(90, Math.floor(Math.min(byW, byH))));
    }
  } catch (_err) { /* ignore */ }
  return 48;
}

function RulesModal({ title, rules, onClose }) {
  const list = Array.isArray(rules) && rules.length ? rules : LUZHANQI.rules;
  return h('div', {
    className: 'gbs-modal',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': '规则说明',
    onClick: (e) => { if (e.target === e.currentTarget) onClose(); },
  },
  h('div', { className: 'gbs-modal-card' },
    h('div', { className: 'gbs-modal-head' },
      h('h2', null, '规则 · ' + (title || '工兵司令团')),
      h('button', { className: 'gbs-btn', type: 'button', onClick: onClose }, '关闭')),
    h('ul', { className: 'gbs-modal-list' }, list.map((r, i) => h('li', { key: i }, r)))));
}

function RoleLibraryModal({ target, role, onTarget, onCharacter, onVariant, onClose }) {
  const targetTabs = [['player', '我的角色'], ['ai', 'AI 的角色']];
  const variantTabs = [['girl', '常规比例'], ['chibi', 'Q版']];
  const current = role || DEFAULT_ROLES.player;
  return h('div', {
    className: 'gbs-modal',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': '角色库',
    onClick: (e) => { if (e.target === e.currentTarget) onClose(); },
  },
  h('div', { className: 'gbs-modal-card gbs-modal-wide' },
    h('div', { className: 'gbs-modal-head' },
      h('h2', null, '角色库'),
      h('button', { className: 'gbs-btn', type: 'button', onClick: onClose }, '关闭')),
    h('div', { className: 'gbs-tabs' }, targetTabs.map(([key, label]) => h('button', {
      key,
      type: 'button',
      className: 'gbs-tab' + (target === key ? ' gbs-tab-active' : ''),
      onClick: () => onTarget(key),
    }, label))),
    h('div', { className: 'gbs-tabs' }, variantTabs.map(([key, label]) => h('button', {
      key,
      type: 'button',
      className: 'gbs-tab' + (current.variant === key ? ' gbs-tab-active' : ''),
      onClick: () => onVariant(key),
    }, label))),
    h('div', { className: 'gbs-char-grid' }, CHARACTERS.map((def) => h('button', {
      key: def.id,
      type: 'button',
      className: 'gbs-char-card' + (current.character === def.id ? ' gbs-char-card-active' : ''),
      onClick: () => onCharacter(def.id),
      title: def.name,
    },
    h('span', { className: 'gbs-char-thumb' }, h('img', { src: roleImage({ character: def.id, variant: current.variant }), alt: def.name })),
    h('span', { className: 'gbs-char-card-name' }, def.name)))),
    h('div', { className: 'gbs-credit' },
      '角色素材：ApprenTice（Apprentice-Geo / AI-Fanworks）· CC BY-NC-SA 4.0；索引：AI Girls Atlas。图片经等比缩小并转码后内嵌于插件，仅作非商业用途，保留署名。',
      ' ',
      h('a', { href: 'https://github.com/HABAI182/ai-girls-atlas', target: '_blank', rel: 'noreferrer' }, 'AI Girls Atlas'))));
}

function AiModelModal({ current, catalog, onPick, onRefresh, onClose }) {
  const providers = Array.isArray(catalog.providers) ? catalog.providers : [];
  const models = Array.isArray(catalog.models) ? catalog.models : [];
  const errors = Array.isArray(catalog.errors) ? catalog.errors : [];
  const groups = providers.map((p) => ({
    provider: p.id,
    name: p.name || p.id,
    items: models.filter((m) => m.provider === p.id),
    error: errors.find((e) => e.provider === p.id),
  })).filter((g) => g.items.length || g.error);
  const loading = catalog.status === 'loading' || catalog.status === 'idle';
  return h('div', {
    className: 'gbs-modal',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': '选择 AI 模型',
    onClick: (e) => { if (e.target === e.currentTarget) onClose(); },
  },
  h('div', { className: 'gbs-modal-card gbs-modal-wide' },
    h('div', { className: 'gbs-modal-head' },
      h('h2', null, '选择 AI 模型'),
      h('button', { className: 'gbs-btn', type: 'button', onClick: onClose }, '关闭')),
    h('div', { className: 'gbs-tips' },
      '选中模型后，轮到 AI 走棋时会调用 DSH 中当前已配置的该模型（消耗对应的账号/API 额度）；只发送已翻开的棋盘信息和合法动作，不发送暗棋内容。选择「内置策略」则不调用任何模型。'),
    h('button', {
      type: 'button',
      className: 'gbs-model-item' + (!current ? ' gbs-model-item-active' : ''),
      onClick: () => onPick(null),
    },
    h('span', { className: 'gbs-model-name' }, '内置启发式（不调用模型）'),
    h('span', { className: 'gbs-model-desc' }, '离线可用；模型调用失败时也会自动退回这里')),
    catalog.status === 'error'
      ? h('div', { className: 'gbs-ai-warn' }, '读取模型列表失败：' + (catalog.error || '未知错误'))
      : null,
    loading ? h('div', { className: 'gbs-msg' }, '正在读取 DSH 当前可用的模型…') : null,
    catalog.status === 'ready'
      ? (groups.length
        ? groups.map((g) => h('div', { key: g.provider, className: 'gbs-model-group' },
          h('div', { className: 'gbs-model-group-title' }, g.name + '（' + g.provider + '）'),
          g.items.map((m) => h('button', {
            key: m.provider + '/' + m.id,
            type: 'button',
            className: 'gbs-model-item' + (current && current.provider === m.provider && current.model === m.id ? ' gbs-model-item-active' : ''),
            onClick: () => onPick({ provider: m.provider, providerName: m.providerName || g.name, model: m.id, name: m.name }),
          },
          h('span', { className: 'gbs-model-name' }, m.name),
          h('span', { className: 'gbs-model-desc' }, m.id + (m.description ? ' · ' + m.description : '')))),
          g.error ? h('div', { className: 'gbs-ai-warn' }, '该提供方读取模型失败：' + g.error.message) : null))
        : h('div', { className: 'gbs-msg' }, '当前没有可用的模型。请先在 DSH 的模型设置中配置提供方，然后点「刷新列表」。'))
      : null,
    h('div', { className: 'gbs-model-actions' },
      h('button', { className: 'gbs-btn', type: 'button', onClick: onRefresh, disabled: catalog.status === 'loading' },
        catalog.status === 'loading' ? '读取中…' : '刷新列表'))));
}

function GamePage() {
  const [soloGameId, setSoloGameId] = React.useState(loadGameId);
  const [game, setGame] = React.useState(() => {
    const initialId = loadGameId();
    const initialAdapter = GAME_ADAPTERS[initialId] || LUZHANQI;
    return loadSavedGameFor(initialId) || initialAdapter.createGame((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0);
  });
  const [selected, setSelected] = React.useState(-1);
  const [showRules, setShowRules] = React.useState(false);
  const [showRoles, setShowRoles] = React.useState(false);
  const [roleTarget, setRoleTarget] = React.useState('player');
  const [roles, setRoles] = React.useState(loadRoles);
  const [boardTheme, setBoardTheme] = React.useState(loadBoardTheme);
  const [aiModel, setAiModel] = React.useState(loadAiModel);
  const [showModels, setShowModels] = React.useState(false);
  const [modelCatalog, setModelCatalog] = React.useState({ status: 'idle', providers: [], models: [], errors: [], error: '' });
  const [aiNotice, setAiNotice] = React.useState('');
  const [cell, setCell] = React.useState(initialCell);
  const frameRef = React.useRef(null);
  const [mode, setMode] = React.useState('solo');
  const [online, setOnline] = React.useState(emptyOnlineState);
  const [lobbyServer, setLobbyServer] = React.useState(loadOnlineServerUrl);
  const [lobbyNick, setLobbyNick] = React.useState('');
  const [lobbyCode, setLobbyCode] = React.useState('');
  const [lobbyBusy, setLobbyBusy] = React.useState(false);
  const [lobbyError, setLobbyError] = React.useState('');
  const [lobbyGame, setLobbyGame] = React.useState(() => loadGameId());
  const onlineClientRef = React.useRef(null);
  const soloGameRef = React.useRef(null);
  const effectiveGameId = (mode === 'online' && online.room && online.room.game && GAME_ADAPTERS[online.room.game]) ? online.room.game : (GAME_ADAPTERS[soloGameId] ? soloGameId : DEFAULT_GAME_ID);
  const adapter = GAME_ADAPTERS[effectiveGameId] || LUZHANQI;
  if (!onlineClientRef.current) {
    onlineClientRef.current = new OnlineClient((evt) => {
      setOnline((prev) => reduceOnlineEvent(prev, evt));
    });
  }

  React.useEffect(() => { if (mode === 'solo') saveGameFor(soloGameId, game); }, [game, mode, soloGameId]);
  React.useEffect(() => { saveRoles(roles); }, [roles]);
  React.useEffect(() => { saveBoardTheme(boardTheme); }, [boardTheme]);
  React.useEffect(() => { saveAiModel(aiModel); }, [aiModel]);

  React.useEffect(() => () => {
    const client = onlineClientRef.current;
    if (client) {
      client.onEvent = () => {};
      client.leave();
    }
  }, []);

  React.useEffect(() => {
    if (mode !== 'online' || !online.room || !online.view) return;
    setGame(mapOnlineViewForGame(effectiveGameId, online.view, online.room));
    setSelected(-1);
  }, [mode, online.room, online.view]);

  React.useEffect(() => {
    if (mode !== 'solo' || game.over || game.turn !== 'ai') return undefined;
    const soloId = soloGameId;
    const soloAdapter = GAME_ADAPTERS[soloId] || LUZHANQI;
    let cancelled = false;
    const timer = setTimeout(async () => {
      let action = null;
      if (aiModel) {
        try {
          action = await requestModelAction(game, aiModel, soloId);
          if (!cancelled) setAiNotice('');
        } catch (err) {
          if (!cancelled) setAiNotice('AI 模型调用失败，已改用内置策略' + (err && err.message ? '：' + err.message : ''));
        }
      }
      if (cancelled) return;
      if (!action) action = soloAdapter.chooseAiAction(game);
      if (!action) return;
      setGame((cur) => {
        if (cur.over || cur.turn !== 'ai' || cur.ply !== game.ply) return cur;
        try { return soloAdapter.applyAction(cur, action); } catch (_err) { return cur; }
      });
    }, 620);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [game, aiModel, mode, soloGameId]);

  // 量出棋盘区域的可用宽度/高度，把棋盘缩放成一屏放得下
  React.useEffect(() => {
    const el = frameRef.current;
    if (!el) return undefined;
    const gid = effectiveGameId;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      const innerW = w - 22;
      const innerH = h - 22;
      let next;
      if (gid === 'xiangqi') next = Math.max(18, Math.floor(Math.min(innerW / 9.4, innerH / 10.4)));
      else if (gid === 'gomoku') next = Math.max(14, Math.floor(Math.min(innerW / 15.4, innerH / 15.4)));
      else next = Math.max(24, Math.floor(Math.min(innerW / COLS, (innerH * UNIT) / VIEW_H)));
      setCell((prev) => (prev === next ? prev : next));
    };
    measure();
    let ro;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      ro.observe(el);
    }
    window.addEventListener('resize', measure);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [effectiveGameId]);

  React.useEffect(() => {
    if (!showRules && !showRoles && !showModels) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') { setShowRules(false); setShowRoles(false); setShowModels(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showRules, showRoles, showModels]);

  const targets = React.useMemo(() => {
    if (selected < 0 || game.over || game.turn !== 'player') return new Set();
    if (effectiveGameId === 'luzhanqi') {
      if (game.playerColor === null) return new Set();
      return new Set(legalTargets(game, selected));
    }
    if (effectiveGameId === 'xiangqi') {
      try {
        const acts = adapter.legalActions(game, 'player');
        return new Set(acts.filter((a) => a.type === 'move' && a.from === selected).map((a) => a.to));
      } catch (_err) { return new Set(); }
    }
    return new Set();
  }, [game, selected, effectiveGameId]);

  const bubbles = React.useMemo(() => {
    const base = (mode === 'online' && (!online.room || online.room.role !== 'player'))
      ? { player: '', ai: '' }
      : computeGameBubbles(effectiveGameId, game);
    if (mode === 'online' && online.room && online.room.role === 'player' && online.view && !online.view.over) {
      const otherSeat = online.room.seat === 'A' ? 'B' : 'A';
      if (online.presence && online.presence[otherSeat] === false) return { ...base, ai: '对手已掉线，等待重连…' };
    }
    return base;
  }, [game, mode, online.room, online.view, online.presence, effectiveGameId]);

  function newGame() {
    setSelected(-1);
    setAiNotice('');
    const soloAdapter = GAME_ADAPTERS[soloGameId] || LUZHANQI;
    setGame(soloAdapter.createGame((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0));
  }

  function chooseSoloGame(nextId) {
    if (mode !== 'solo' || nextId === soloGameId || !GAME_ADAPTERS[nextId]) return;
    saveGameFor(soloGameId, game);
    saveGameId(nextId);
    setSoloGameId(nextId);
    setLobbyGame(nextId);
    const nextAdapter = GAME_ADAPTERS[nextId];
    const saved = loadSavedGameFor(nextId);
    setSelected(-1);
    setAiNotice('');
    setGame(saved || nextAdapter.createGame((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0));
  }

  function enterOnline() {
    if (mode === 'online') return;
    soloGameRef.current = game;
    setOnline(emptyOnlineState());
    setLobbyGame(soloGameId);
    setLobbyError('');
    setShowModels(false);
    setShowRoles(false);
    setSelected(-1);
    setMode('online');
  }

  function exitOnline() {
    const client = onlineClientRef.current;
    if (client) client.leave();
    const back = soloGameRef.current;
    soloGameRef.current = null;
    setOnline(emptyOnlineState());
    setLobbyError('');
    setMode('solo');
    setSelected(-1);
    if (back) setGame(back);
  }

  function leaveRoomToLobby() {
    const client = onlineClientRef.current;
    if (client) client.leave();
    setOnline(emptyOnlineState());
    setLobbyError('');
    setSelected(-1);
  }

  function resumeOnlineRoom() {
    const client = onlineClientRef.current;
    if (!client) return;
    const saved = client.resumeSaved();
    if (!saved) { setLobbyError('没有可以继续的房间'); return; }
    setLobbyError('');
    setOnline((prev) => ({ ...prev, room: saved, error: '' }));
  }

  async function handleCreateRoom() {
    const client = onlineClientRef.current;
    if (!client || lobbyBusy) return;
    setLobbyBusy(true);
    setLobbyError('');
    try {
      const room = await client.createRoom(lobbyServer, lobbyNick, GAME_ADAPTERS[lobbyGame] ? lobbyGame : DEFAULT_GAME_ID);
      saveOnlineServerUrl(lobbyServer);
      if (room.game && GAME_ADAPTERS[room.game]) setLobbyGame(room.game);
      setOnline((prev) => ({ ...prev, room, error: '' }));
    } catch (err) {
      setLobbyError((err && err.message) || '创建房间失败');
    } finally {
      setLobbyBusy(false);
    }
  }

  async function handleJoinRoom() {
    const client = onlineClientRef.current;
    if (!client || lobbyBusy) return;
    setLobbyBusy(true);
    setLobbyError('');
    try {
      const room = await client.joinRoom(lobbyServer, lobbyCode, lobbyNick);
      saveOnlineServerUrl(lobbyServer);
      if (room.game && GAME_ADAPTERS[room.game]) setLobbyGame(room.game);
      setOnline((prev) => ({ ...prev, room, error: '' }));
    } catch (err) {
      setLobbyError((err && err.message) || '加入房间失败');
    } finally {
      setLobbyBusy(false);
    }
  }

  function handleOnlineCell(index) {
    const client = onlineClientRef.current;
    const room = online.room;
    const view = online.view;
    if (!client || !room || !view || room.role !== 'player') return;
    if (online.connection !== 'open' || online.status !== 'playing' || view.over) return;
    if (view.turnSeat !== room.seat) return;
    const gid = effectiveGameId;
    if (gid === 'gomoku') {
      if (view.board[index]) { setSelected(-1); return; }
      client.action({ type: 'place', index });
      return;
    }
    if (gid === 'xiangqi') {
      if (selected >= 0 && targets.has(index)) {
        client.action({ type: 'move', from: selected, to: index });
        setSelected(-1);
        return;
      }
      const p = view.board[index];
      if (!p) { setSelected(-1); return; }
      const myColor = view.colors && view.colors[room.seat];
      if (!myColor || p.color !== myColor) { setSelected(-1); return; }
      let hasMove = false;
      try { hasMove = adapter.legalActions(game, 'player').some((a) => a.type === 'move' && a.from === index); } catch (_err) { hasMove = false; }
      if (!hasMove) { setSelected(-1); return; }
      setSelected(selected === index ? -1 : index);
      return;
    }
    if (selected >= 0 && targets.has(index)) {
      client.action({ type: 'move', from: selected, to: index });
      setSelected(-1);
      return;
    }
    const p = view.board[index];
    if (!p) { setSelected(-1); return; }
    if (!p.revealed) {
      client.action({ type: 'flip', index });
      setSelected(-1);
      return;
    }
    const myColor = view.colors && view.colors[room.seat];
    if (!myColor || p.color !== myColor) { setSelected(-1); return; }
    if (p.type === 'dilei' || p.type === 'junqi') { setSelected(-1); return; }
    setSelected(selected === index ? -1 : index);
  }

  function resignOnline() {
    const client = onlineClientRef.current;
    if (client && online.room && online.room.role === 'player' && online.status === 'playing' && online.view && !online.view.over) client.resign();
  }

  function rematchOnline() {
    const client = onlineClientRef.current;
    if (client && online.room && online.room.role === 'player' && online.status === 'finished') client.rematch();
  }

  function handleCell(index) {
    if (mode === 'online') { handleOnlineCell(index); return; }
    if (game.over || game.turn !== 'player') return;
    const gid = effectiveGameId;
    if (gid === 'gomoku') {
      if (game.board[index]) return;
      setSelected(-1);
      setGame(adapter.applyAction(game, { type: 'place', index }));
      return;
    }
    if (gid === 'xiangqi') {
      if (selected >= 0 && targets.has(index)) {
        const from = selected;
        setSelected(-1);
        setGame(adapter.applyAction(game, { type: 'move', from, to: index }));
        return;
      }
      const p = game.board[index];
      if (!p || (game.playerColor && p.color !== game.playerColor)) { setSelected(-1); return; }
      let hasMove = false;
      try { hasMove = adapter.legalActions(game, 'player').some((a) => a.type === 'move' && a.from === index); } catch (_err) { hasMove = false; }
      if (!hasMove) { setSelected(-1); return; }
      setSelected(selected === index ? -1 : index);
      return;
    }
    if (selected >= 0 && targets.has(index)) {
      setSelected(-1);
      setGame(applyAction(game, { type: 'move', from: selected, to: index }));
      return;
    }
    const p = game.board[index];
    if (!p) { setSelected(-1); return; }
    if (!p.revealed) {
      setSelected(-1);
      setGame(applyAction(game, { type: 'flip', index }));
      return;
    }
    if (game.playerColor === null) { setSelected(-1); return; }
    if (p.color !== game.playerColor) { setSelected(-1); return; }
    if (p.type === 'dilei' || p.type === 'junqi') { setSelected(-1); return; }
    setSelected(selected === index ? -1 : index);
  }

  function openLibrary() {
    setRoleTarget('player');
    setShowRoles(true);
  }

  function pickCharacter(id) {
    setRoles((prev) => ({
      ...prev,
      [roleTarget]: { ...prev[roleTarget], character: findCharacter(id) ? id : prev[roleTarget].character },
    }));
  }

  function pickVariant(variant) {
    setRoles((prev) => ({
      ...prev,
      [roleTarget]: { ...prev[roleTarget], variant: variant === 'chibi' ? 'chibi' : 'girl' },
    }));
  }

  async function loadModels() {
    setModelCatalog({ status: 'loading', providers: [], models: [], errors: [], error: '' });
    try {
      const res = await fetch('/gongbing-siling/models', { credentials: 'same-origin' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      setModelCatalog({
        status: 'ready',
        providers: Array.isArray(data.providers) ? data.providers : [],
        models: Array.isArray(data.models) ? data.models : [],
        errors: Array.isArray(data.errors) ? data.errors : [],
        error: '',
      });
    } catch (err) {
      setModelCatalog({ status: 'error', providers: [], models: [], errors: [], error: (err && err.message) || '读取失败' });
    }
  }

  function openModelPicker() {
    setShowModels(true);
    if (modelCatalog.status !== 'ready' && modelCatalog.status !== 'loading') loadModels();
  }

  function pickAiModel(value) {
    setAiModel(value);
    setAiNotice('');
    setShowModels(false);
  }

  const onlineRoom = online.room;
  const onlineRole = onlineRoom ? onlineRoom.role : null;
  const onlineSeat = onlineRoom && onlineRole === 'player' ? onlineRoom.seat : null;
  const otherSeat = onlineSeat === 'A' ? 'B' : (onlineSeat === 'B' ? 'A' : null);

  const onlineCanAct = mode !== 'online' || (online.connection === 'open' && onlineRole === 'player' && online.status === 'playing');
  const isLz = effectiveGameId === 'luzhanqi';
  const isXq = effectiveGameId === 'xiangqi';
  const isGm = effectiveGameId === 'gomoku';
  const selectedPiece = selected >= 0 ? game.board[selected] : null;
  function selectionLabel(piece) {
    if (!piece) return '';
    if (isXq) return xiangqiChar(piece);
    if (isLz) return pieceLabel(piece.type);
    return '';
  }
  let turnPrompt;
  if (isLz) turnPrompt = '轮到你：翻一枚暗棋，或移动自己的棋子';
  else if (isXq) turnPrompt = '轮到你：点击己方棋子，再点绿色高亮格走棋';
  else turnPrompt = '轮到你：点击空交叉点落子';

  let status;
  if (mode === 'online') {
    if (online.connection === 'reconnecting') status = '连接断开，正在重连…';
    else if (online.connection === 'connecting' || online.connection === 'idle') status = '正在连接联机房间…';
    else if (online.connection === 'closed') status = online.error || '联机连接已断开';
    else if (online.status === 'finished') {
      if (onlineRole === 'spectator') status = '对局结束：' + (online.view && online.view.winner ? ((online.view.winner === 'A' ? '玩家A' : '玩家B') + ' 获胜') : '和棋');
      else if (online.view && online.view.winner === onlineSeat) status = '🎉 你赢了！';
      else if (online.view && online.view.winner) status = '对手赢了，再来一局吧';
      else status = '和棋';
    } else if (onlineRole === 'spectator') {
      const turnName = online.view && online.view.turnSeat === 'A' ? '玩家A' : '玩家B';
      status = '观战中：轮到 ' + turnName + ' 走棋';
    } else if (online.presence && otherSeat && online.presence[otherSeat] === false) {
      status = '对手已掉线，等待重连…';
    } else if (online.view && online.view.turnSeat === onlineSeat) {
      if (isLz && online.view.colors && online.view.colors[onlineSeat] == null) status = '你是先手：翻开任意一枚暗棋，它的颜色就是你的阵营';
      else if (selected >= 0 && selectedPiece) status = `已选中「${selectionLabel(selectedPiece)}」，点击绿色高亮格走棋`;
      else status = turnPrompt;
    } else status = '等待对手走棋…';
  } else if (game.over) status = game.winner === 'player' ? '🎉 你赢了！' : game.winner === 'ai' ? (isLz ? 'AI 赢了，再来一局吧' : '对手赢了，再来一局吧') : '和棋';
  else if (game.turn === 'player') {
    if (isLz && game.playerColor === null) status = '先手：翻开任意一枚暗棋，它的颜色就是你的阵营';
    else if (selected >= 0 && selectedPiece) status = `已选中「${selectionLabel(selectedPiece)}」，点击绿色高亮格走棋`;
    else status = turnPrompt;
  } else status = 'AI 思考中…';

  let lastMessage;
  if (mode === 'online') {
    const view = online.view;
    if (!view) lastMessage = '';
    else if (isLz) lastMessage = (view.events || []).map((ev) => describeOnlineEvent(view, ev, onlineRole === 'player' ? onlineSeat : null)).filter(Boolean).join(' ');
    else {
      const names = onlineRole === 'player' ? undefined : { player: '玩家A', ai: '玩家B' };
      lastMessage = (game.events || []).map((ev) => describeGameEvent(effectiveGameId, game, ev, names)).filter(Boolean).join(' ');
    }
  } else {
    lastMessage = (game.events || []).map((ev) => describeGameEvent(effectiveGameId, game, ev)).filter(Boolean).join(' ');
  }

  const hidden = isLz ? game.board.reduce((n, p) => n + (p && !p.revealed ? 1 : 0), 0) : 0;

  const cells = !isLz ? [] : game.board.map((p, i) => {
    const isTarget = targets.has(i);
    const isSelected = selected === i;
    const isOwn = p && p.revealed && game.playerColor !== null && p.color === game.playerColor;
    const movableOwn = isOwn && p.type !== 'dilei' && p.type !== 'junqi';
    const canClick = !game.over && game.turn === 'player' && onlineCanAct && (isTarget || (p && !p.revealed) || movableOwn);
    const cls = 'gbs-cell' + (canClick ? ' gbs-clickable' : '') + (isSelected ? ' gbs-selected' : '') + (isTarget ? ' gbs-target' : '');
    let aria;
    if (p) {
      aria = p.revealed ? `${p.color === 'red' ? '红方' : '黑方'}${pieceLabel(p.type)}` : '暗棋';
    } else {
      aria = CAMPS.has(i) ? '空行营' : '空位';
    }
    const kids = [];
    if (p) {
      if (p.revealed) kids.push(h('span', { key: 't', className: 'gbs-tile ' + (p.color === 'red' ? 'gbs-red' : 'gbs-black') }, pieceLabel(p.type)));
      else kids.push(h('span', { key: 't', className: 'gbs-tile gbs-hidden' }, '军'));
    } else if (isTarget) {
      kids.push(h('span', { key: 'hint', className: 'gbs-hint' }));
    }
    return h('button', {
      key: i,
      type: 'button',
      className: cls,
      onClick: () => handleCell(i),
      'aria-label': aria,
      'aria-pressed': isSelected ? true : undefined,
    }, kids);
  });

  const colorName = (c) => (c === 'red' ? '红方' : c === 'black' ? '黑方' : c === 'white' ? '白方' : '未定');
  let playerColorText;
  let aiColorText;
  if (mode === 'online') {
    if (online.view) {
      if (onlineRole === 'player') {
        playerColorText = colorName(online.view.colors && online.view.colors[onlineSeat]);
        aiColorText = colorName(online.view.colors && online.view.colors[otherSeat]);
      } else {
        playerColorText = colorName(online.view.colors && online.view.colors.A);
        aiColorText = colorName(online.view.colors && online.view.colors.B);
      }
    } else {
      playerColorText = '未定（首翻决定）';
      aiColorText = '未定';
    }
  } else {
    playerColorText = game.playerColor ? colorName(game.playerColor) : '未定（首翻决定）';
    aiColorText = game.aiColor ? colorName(game.aiColor) : '未定';
  }
  const youLabel = mode === 'online' ? (onlineRole === 'player' ? '你的阵营' : '玩家 A') : '你的阵营';
  const oppLabel = mode === 'online' ? (onlineRole === 'player' ? '对手阵营' : '玩家 B') : 'AI 阵营';

  const rowH = Math.max(1, Math.round(cell * ROW_STEP / UNIT));
  const band = Math.round(cell * ROW_BAND / UNIT);
  const gridW = cell * COLS;
  const gridH = rowH * ROWS + band;
  const gridStyle = {
    gridTemplateColumns: `repeat(${COLS}, ${cell}px)`,
    gridTemplateRows: `repeat(6, ${rowH}px) ${band}px repeat(6, ${rowH}px)`,
    width: gridW + 'px',
    height: gridH + 'px',
    '--gbs-cell': cell + 'px',
    '--gbs-row': rowH + 'px',
  };

  function renderGameTabs() {
    return h('div', { className: 'gbs-gametabs', role: 'tablist', 'aria-label': '选择游戏' },
      GAME_ORDER.map((gid) => {
        const g = GAME_ADAPTERS[gid];
        const active = effectiveGameId === gid;
        return h('button', {
          key: gid,
          type: 'button',
          role: 'tab',
          'aria-selected': active ? 'true' : 'false',
          className: 'gbs-gametab' + (active ? ' gbs-gametab-active' : ''),
          onClick: () => chooseSoloGame(gid),
        }, g.name);
      }));
  }

  function renderXiangqiBoard() {
    const w = cell * 9;
    const hgt = cell * 10;
    const buttons = game.board.map((p, i) => {
      const r = Math.floor(i / 9);
      const c = i % 9;
      const isSel = selected === i;
      const isTarget = targets.has(i);
      const clickable = !game.over && game.turn === 'player' && onlineCanAct && (isTarget || (p && p.color === game.playerColor));
      const cls = 'gbs-xq-cell' + (clickable ? ' gbs-xq-clickable' : '') + (isSel ? ' gbs-xq-selected' : '') + (isTarget ? ' gbs-xq-target' : '');
      const kids = [];
      if (p) {
        kids.push(h('span', {
          key: 'p',
          className: 'gbs-xq-piece ' + (p.color === 'red' ? 'gbs-xq-red' : 'gbs-xq-black'),
          style: { width: Math.round(cell * 0.84) + 'px', height: Math.round(cell * 0.84) + 'px', fontSize: Math.round(cell * 0.5) + 'px' },
        }, xiangqiChar(p)));
      } else if (isTarget) {
        kids.push(h('span', { key: 'h', className: 'gbs-xq-hint', style: { width: Math.round(cell * 0.3) + 'px', height: Math.round(cell * 0.3) + 'px' } }));
      }
      return h('button', {
        key: i,
        type: 'button',
        className: cls,
        style: { left: Math.round((0.5 + c) * cell) + 'px', top: Math.round((0.5 + r) * cell) + 'px', width: Math.round(cell * 0.9) + 'px', height: Math.round(cell * 0.9) + 'px' },
        'aria-label': p ? xiangqiPieceLabel(p) : '空位',
        'aria-pressed': isSel ? true : undefined,
        onClick: () => handleCell(i),
      }, kids);
    });
    return h('div', { className: 'gbs-xq', style: { width: w + 'px', height: hgt + 'px' } }, XiangqiBackLines(), buttons);
  }

  function renderGomokuBoard() {
    const side = cell * 15;
    const buttons = game.board.map((p, i) => {
      const r = Math.floor(i / 15);
      const c = i % 15;
      const clickable = !game.over && game.turn === 'player' && onlineCanAct && !p;
      const cls = 'gbs-gm-cell' + (clickable ? ' gbs-gm-clickable' : '');
      const kids = [];
      if (p) {
        kids.push(h('span', {
          key: 's',
          className: 'gbs-gm-stone ' + (p.color === 'black' ? 'gbs-gm-black' : 'gbs-gm-white'),
          style: { width: Math.round(cell * 0.82) + 'px', height: Math.round(cell * 0.82) + 'px' },
        }));
      }
      return h('button', {
        key: i,
        type: 'button',
        className: cls,
        style: { left: Math.round((0.5 + c) * cell) + 'px', top: Math.round((0.5 + r) * cell) + 'px', width: Math.round(cell * 0.9) + 'px', height: Math.round(cell * 0.9) + 'px' },
        'aria-label': p ? (p.color === 'black' ? '黑子' : '白子') : (gomokuCoord(i) + ' 空位'),
        onClick: () => handleCell(i),
      }, kids);
    });
    return h('div', { className: 'gbs-gm', style: { width: side + 'px', height: side + 'px' } }, GomokuBackLines(), buttons);
  }

  function roleColumn(side) {
    const role = roles[side];
    const bubble = bubbles[side];
    const def = findCharacter(role.character) || CHARACTERS[0];
    return h('div', { className: 'gbs-role-col' + (bubble ? ' gbs-talking' : '') },
      h('div', { className: 'gbs-role-inner' },
        bubble ? h('div', { key: 'bubble-wrap', className: 'gbs-bubble-wrap' }, h('div', { className: 'gbs-bubble' }, bubble)) : null,
        h('div', { className: 'gbs-lookcard' + (role.variant === 'chibi' ? ' gbs-chibi' : '') },
          h('img', {
            className: 'gbs-avatar',
            src: roleImage(role),
            alt: def.name + (role.variant === 'chibi' ? ' Q版' : '') + ' 角色立绘',
            draggable: false,
          })),
        h('div', { className: 'gbs-role-name' }, def.name)));
  }

  function roleLine(side) {
    const prefix = side === 'player'
      ? (mode === 'online' ? (onlineRole === 'player' ? '你 · ' : '玩家A · ') : '你 · ')
      : (mode === 'online' ? (onlineRole === 'player' ? '对手 · ' : '玩家B · ') : 'AI · ');
    return h('div', { className: 'gbs-role-line' },
      h('span', { className: 'gbs-role-mini' }, h('img', { src: roleImage(roles[side]), alt: '' })),
      h('span', null, prefix + roleLabelOf(roles[side])));
  }

  function onlineConnLabel() {
    if (online.connection === 'open') return '已连接';
    if (online.connection === 'reconnecting') return '连接断开，正在重连…';
    if (online.connection === 'closed') return '连接已断开';
    if (online.connection === 'connecting') return '正在连接…';
    return '未连接';
  }

  function renderOnlineLobby() {
    const saved = loadSavedOnlineSession();
    return h('div', { className: 'gbs-page' },
      h('style', null, CSS),
      h('div', { className: 'gbs-inner' },
        h('header', { className: 'gbs-header' },
          h('h1', { className: 'gbs-title' }, '游戏盒子', h('span', { className: 'gbs-subtitle' }, '联机对战 · 2 人下棋 + 2 人观战')),
          h('div', { className: 'gbs-actions' },
            h('button', { className: 'gbs-btn', type: 'button', onClick: exitOnline }, '返回单机'))),
        h('div', { className: 'gbs-online-wrap' },
          h('div', { className: 'gbs-online-card' },
            h('h2', { className: 'gbs-online-title' }, '联机对战'),
            h('div', { className: 'gbs-field' }, h('span', null, '选择游戏（由房主决定，加入者自动跟随）'),
              h('div', { className: 'gbs-gamepick' }, GAME_ORDER.map((gid) => {
                const g = GAME_ADAPTERS[gid];
                const active = lobbyGame === gid;
                return h('button', { key: gid, type: 'button', className: 'gbs-gamepick-btn' + (active ? ' gbs-gamepick-active' : ''), onClick: () => setLobbyGame(gid) }, g.name);
              }))),
            h('div', { className: 'gbs-tips' }, (GAME_ADAPTERS[lobbyGame] || LUZHANQI).tagline + '。' + (lobbyGame === 'luzhanqi' ? '房主先手，首翻定色，暗棋信息只存在服务器。' : lobbyGame === 'xiangqi' ? '红方（房主）先手；走棋、将军与胜负由服务器判定。' : '黑方（房主）先手，双方轮流落子，五子连珠获胜。')),
            h('div', { className: 'gbs-tips' }, '房间最多 2 人下棋 + 2 人观战；前两位加入的是下棋玩家，之后加入的自动成为观战者。'),
            h('label', { className: 'gbs-field' }, h('span', null, '联机服务器地址'),
              h('input', { className: 'gbs-input', type: 'text', value: lobbyServer, spellCheck: false, onChange: (e) => setLobbyServer(e.target.value), placeholder: 'ws://47.86.42.152 或 wss://你的域名' })),
            h('label', { className: 'gbs-field' }, h('span', null, '昵称（可选，最多 16 字）'),
              h('input', { className: 'gbs-input', type: 'text', value: lobbyNick, maxLength: 16, onChange: (e) => setLobbyNick(e.target.value), placeholder: '你的昵称' })),
            lobbyError ? h('div', { className: 'gbs-online-error' }, lobbyError) : null,
            h('div', { className: 'gbs-online-actions' },
              h('button', { className: 'gbs-btn gbs-btn-primary', type: 'button', disabled: lobbyBusy, onClick: handleCreateRoom }, lobbyBusy ? '处理中…' : '创建房间')),
            h('div', { className: 'gbs-online-sep' }, '或加入朋友的房间'),
            h('div', { className: 'gbs-online-join' },
              h('input', { className: 'gbs-input', type: 'text', value: lobbyCode, maxLength: 8, spellCheck: false, onChange: (e) => setLobbyCode(e.target.value.toUpperCase()), placeholder: '输入 6 位房间码' }),
              h('button', { className: 'gbs-btn', type: 'button', disabled: lobbyBusy, onClick: handleJoinRoom }, '加入房间')),
            saved ? h('button', { className: 'gbs-btn gbs-btn-block', type: 'button', onClick: resumeOnlineRoom }, '继续上次房间 ' + saved.code + '（' + (saved.role === 'player' ? '玩家 ' + saved.seat : '观战') + '）') : null,
            h('div', { className: 'gbs-tips' }, '前两位加入的是下棋玩家，之后加入的自动成为观战者（最多 2 位）。观战者看不到暗棋，也不能操作。')))));
  }

  function renderOnlineWaiting() {
    const room = onlineRoom;
    const seatText = room.role === 'player' ? ('玩家 ' + room.seat) : '观战';
    return h('div', { className: 'gbs-page' },
      h('style', null, CSS),
      h('div', { className: 'gbs-inner' },
        h('header', { className: 'gbs-header' },
          h('h1', { className: 'gbs-title' }, '游戏盒子', h('span', { className: 'gbs-subtitle' }, adapter.name + ' · 联机等待中')),
          h('div', { className: 'gbs-actions' },
            h('button', { className: 'gbs-btn', type: 'button', onClick: leaveRoomToLobby }, '返回大厅'),
            h('button', { className: 'gbs-btn', type: 'button', onClick: exitOnline }, '返回单机'))),
        h('div', { className: 'gbs-online-wrap' },
          h('div', { className: 'gbs-online-card' },
            h('h2', { className: 'gbs-online-title' }, room.role === 'player' && room.seat === 'A' ? '房间已创建，等待对手' : '正在进入房间'),
            h('div', { className: 'gbs-room-code' }, room.code),
            h('div', { className: 'gbs-msg' }, '游戏：' + adapter.name + ' · ' + adapter.tagline),
            h('div', { className: 'gbs-tips' }, '把上面的房间码发给朋友，让他在「联机对战」里输入房间码加入；第二位玩家加入后对局立即开始。观战者也可以凭房间码进入观战（最多 2 位）。'),
            h('div', { className: 'gbs-msg' }, '连接：' + onlineConnLabel() + ' · 身份：' + seatText + ' · 对手：' + (online.presence && online.presence.B ? '已加入' : '等待加入…') + ' · 观战：' + (online.presence ? online.presence.spectators : 0) + '/2'),
            (online.error || lobbyError) ? h('div', { className: 'gbs-online-error' }, online.error || lobbyError) : null,
            onlineRole === 'player' && room.seat === 'A' ? h('div', { className: 'gbs-tips' }, '提示：对手加入后本页会自动进入棋盘，无需刷新。') : null,
            h('div', { className: 'gbs-online-actions' },
              h('button', { className: 'gbs-btn', type: 'button', onClick: leaveRoomToLobby }, '返回大厅'))))));
  }

  if (mode === 'online' && !onlineRoom) return renderOnlineLobby();
  if (mode === 'online' && onlineRoom && !online.view) return renderOnlineWaiting();

  return h('div', { className: 'gbs-page' },
    h('style', null, CSS),
    h('div', { className: 'gbs-inner' },
      h('header', { className: 'gbs-header' },
        h('h1', { className: 'gbs-title' }, '游戏盒子', h('span', { className: 'gbs-subtitle' }, mode === 'online' ? (adapter.name + ' · 联机对战 · 2 人下棋 / 2 人观战') : (adapter.name + ' · ' + adapter.tagline))),
        h('div', { className: 'gbs-actions' },
          mode === 'solo'
            ? h('button', { className: 'gbs-btn gbs-btn-primary', type: 'button', onClick: newGame }, '新对局')
            : h('button', { className: 'gbs-btn', type: 'button', onClick: exitOnline }, '返回单机'),
          mode === 'solo' ? h('button', { className: 'gbs-btn', type: 'button', onClick: enterOnline }, '联机对战') : null,
          h('button', { className: 'gbs-btn', type: 'button', onClick: () => setShowRules(true) }, '规则说明'))),
      mode === 'solo' ? renderGameTabs() : null,
      h('div', { className: 'gbs-status' },
        h('span', { className: game.over ? 'gbs-result' : 'gbs-turn' }, status),
        lastMessage ? h('span', { className: 'gbs-last' }, lastMessage) : null),
      h('div', { className: 'gbs-main' },
        h('div', { className: 'gbs-center' },
          h('div', { className: 'gbs-arena' },
            roleColumn('player'),
            h('div', { className: 'gbs-board-frame', ref: frameRef },
              h('div', { className: 'gbs-board' + (isXq ? ' gbs-board-xq' : isGm ? ' gbs-board-gm' : ''), style: { background: boardThemeCss(boardTheme) } },
                isLz
                  ? h('div', { className: 'gbs-grid', style: gridStyle },
                    h(BoardLines),
                    cells.slice(0, 30),
                    h('div', { key: 'band', className: 'gbs-band', style: { gridColumn: '1 / -1', height: band + 'px' } }),
                    cells.slice(30))
                  : isXq ? renderXiangqiBoard() : renderGomokuBoard())),
            roleColumn('ai'))),
        h('aside', { className: 'gbs-side' },
          h('div', { className: 'gbs-card' },
            h('div', { className: 'gbs-card-title' }, '对局 · ' + adapter.name),
            h('div', { className: 'gbs-kv' }, h('span', null, youLabel), h('strong', null, playerColorText)),
            h('div', { className: 'gbs-kv' }, h('span', null, oppLabel), h('strong', null, aiColorText)),
            isLz ? h('div', { className: 'gbs-kv' }, h('span', null, '未翻暗棋'), h('strong', null, hidden + ' 枚')) : null,
            h('div', { className: 'gbs-kv' }, h('span', null, '回合数'), h('strong', null, String(game.ply)))),
          h('div', { className: 'gbs-card' },
            h('div', { className: 'gbs-card-title' }, '上一步'),
            h('div', { className: 'gbs-msg' }, lastMessage || (isLz ? '新对局开始：先翻开一枚暗棋' : isXq ? '新对局开始：红方先行' : '新对局开始：黑方先行'))),
          h('div', { className: 'gbs-card' },
            h('div', { className: 'gbs-card-title' }, '角色'),
            roleLine('player'),
            roleLine('ai'),
            h('button', { className: 'gbs-btn gbs-btn-block', type: 'button', onClick: openLibrary }, '打开角色库')),
          mode === 'online'
            ? h('div', { className: 'gbs-card' },
              h('div', { className: 'gbs-card-title' }, '联机房间'),
              h('div', { className: 'gbs-kv' }, h('span', null, '游戏'), h('strong', null, adapter.name)),
              h('div', { className: 'gbs-kv' }, h('span', null, '房间码'), h('strong', null, onlineRoom.code)),
              h('div', { className: 'gbs-kv' }, h('span', null, '身份'), h('strong', null, onlineRole === 'player' ? ('玩家 ' + onlineSeat) : '观战者')),
              h('div', { className: 'gbs-kv' }, h('span', null, '连接'), h('strong', null, onlineConnLabel())),
              h('div', { className: 'gbs-kv' }, h('span', null, '对手'), h('strong', null, otherSeat && online.presence ? (online.presence[otherSeat] ? '在线' : '掉线') : '—')),
              h('div', { className: 'gbs-kv' }, h('span', null, '观战'), h('strong', null, (online.presence ? online.presence.spectators : 0) + '/2')),
              online.error ? h('div', { className: 'gbs-ai-warn' }, online.error) : null,
              (onlineRole === 'player' && online.status === 'playing' && online.view && !online.view.over)
                ? h('button', { className: 'gbs-btn gbs-btn-block', type: 'button', onClick: resignOnline }, '认输')
                : null,
              (onlineRole === 'player' && online.status === 'finished')
                ? h('button', { className: 'gbs-btn gbs-btn-primary gbs-btn-block', type: 'button', onClick: rematchOnline, disabled: !!(online.rematch && online.rematch[onlineSeat]) }, (online.rematch && online.rematch[onlineSeat]) ? '等待对手确认再来一局…' : '再来一局')
                : null,
              h('button', { className: 'gbs-btn gbs-btn-block', type: 'button', onClick: leaveRoomToLobby }, '离开房间'))
            : h('div', { className: 'gbs-card' },
              h('div', { className: 'gbs-card-title' }, 'AI 引擎'),
              h('div', { className: 'gbs-msg' }, aiModel ? (aiModel.providerName + ' · ' + aiModel.name) : '内置启发式（不调用模型）'),
              h('div', { className: 'gbs-tips' },
                aiModel ? '轮到 AI 时由该模型挑选合法走法；调用失败会自动退回内置策略。' : '目前不调用模型，离线可玩；可在「选择 AI 模型」里改用 DSH 中已有的模型。'),
              aiNotice ? h('div', { className: 'gbs-ai-warn' }, aiNotice) : null,
              h('button', { className: 'gbs-btn gbs-btn-block', type: 'button', onClick: openModelPicker }, '选择 AI 模型')),
          h('div', { className: 'gbs-card' },
            h('div', { className: 'gbs-card-title' }, '棋盘背景'),
            h('div', { className: 'gbs-chip-row' }, BOARD_THEMES.map((theme) => h('button', {
              key: theme.id,
              type: 'button',
              className: 'gbs-chip' + (boardTheme === theme.id ? ' gbs-chip-active' : ''),
              onClick: () => setBoardTheme(theme.id),
            }, theme.name)))),
          isLz
            ? h('div', { className: 'gbs-card' },
              h('div', { className: 'gbs-card-title gbs-card-title-strong' }, '棋盘图例'),
              h('div', { className: 'gbs-legend' }, LEGEND_ITEMS.map((row, idx) => h('div', { key: idx, className: 'gbs-legend-row' },
                h('span', { className: 'gbs-lgi ' + row[0] }, row[1]),
                h('span', { className: 'gbs-legend-text' }, h('b', null, row[2]), h('em', null, row[3]))))))
            : h('div', { className: 'gbs-card' },
              h('div', { className: 'gbs-card-title' }, '玩法速览'),
              isXq
                ? h('div', { className: 'gbs-tips' }, '车：横竖任意步。马：走日，别马腿。炮：隔一子吃。相/象：走田，不过河。仕/士：九宫斜走。帅/将：九宫横竖一格，不可照面。兵/卒：过河可横走。红方先手；将死或无棋可走判负。')
                : h('div', { className: 'gbs-tips' }, '15 路棋盘，黑先白后；横、竖、斜任意方向先连成 5 颗或以上同色棋子获胜。无禁手；棋盘下满无人连五判和棋。')),
          h('div', { className: 'gbs-card' },
            h('div', { className: 'gbs-card-title' }, '操作'),
            h('div', { className: 'gbs-tips' },
              isLz ? '点击暗棋翻开；点击己方已翻开的棋子选中，绿色高亮格为可走位置；再次点击该子取消。'
                : isXq ? '点击己方棋子选中，绿色高亮格为可走位置；再次点击该子取消。' : '点击空交叉点落子；黑方先手，五子连珠即胜。')),
          mode === 'solo' && game.over ? h('button', { className: 'gbs-btn gbs-btn-primary gbs-btn-block', type: 'button', onClick: newGame }, '再来一局') : null)),
    showRules ? h(RulesModal, { title: adapter.name, rules: adapter.rules, onClose: () => setShowRules(false) }) : null,
    showRoles ? h(RoleLibraryModal, {
      target: roleTarget,
      role: roles[roleTarget],
      onTarget: setRoleTarget,
      onCharacter: pickCharacter,
      onVariant: pickVariant,
      onClose: () => setShowRoles(false),
    }) : null,
    showModels ? h(AiModelModal, {
      current: aiModel,
      catalog: modelCatalog,
      onPick: pickAiModel,
      onRefresh: loadModels,
      onClose: () => setShowModels(false),
    }) : null));
}

const clientPlugin = {
  inject: ['slots'],
  apply(ctx) {
    ctx.slots.inject('main', () => ctx.slots.register({
      name: 'main',
      key: 'gongbing-siling',
    }, GamePage));
    ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
      name: 'sidebar.panellist',
      id: 'gongbing-siling',
      order: 40,
      label: () => '游戏盒子',
    }, GameIcon));
  },
};
