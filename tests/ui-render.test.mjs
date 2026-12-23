// 界面冒烟测试：用极简 React 运行时渲染真实 client.js，模拟“翻棋 → AI 应手”
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createOnlineServer } from '../server/index.js';

function buildHarness(options = {}) {
  let modDef = null;
  const storage = new Map();
  const timers = new Map();
  let nextTimer = 1;

  // ---- 极简 React 运行时（只支持本组件用到的 hooks）----
  const instances = new WeakMap();
  let current = null;
  const React = {
    createElement(type, props, ...children) {
      return { type, props: props || {}, children };
    },
    useState(init) {
      const c = current;
      const i = c.cursor++;
      if (!(i in c.hooks)) c.hooks[i] = { value: typeof init === 'function' ? init() : init };
      const hook = c.hooks[i];
      return [hook.value, (v) => { hook.value = typeof v === 'function' ? v(hook.value) : v; }];
    },
    useMemo(fn, deps) {
      const c = current;
      const i = c.cursor++;
      const prev = c.hooks[i];
      const changed = !prev || !deps || deps.length !== prev.deps.length || deps.some((d, k) => !Object.is(d, prev.deps[k]));
      if (changed) c.hooks[i] = { deps, value: fn() };
      return c.hooks[i].value;
    },
    useEffect(fn, deps) {
      const c = current;
      const i = c.cursor++;
      const prev = c.hooks[i];
      const changed = !prev || !deps || deps.length !== prev.deps.length || deps.some((d, k) => !Object.is(d, prev.deps[k]));
      if (changed) {
        if (prev && typeof prev.cleanup === 'function') prev.cleanup();
        c.hooks[i] = { deps };
        c.effects.push({ index: i, fn });
      }
    },
    useRef(init) {
      const c = current;
      const i = c.cursor++;
      if (!(i in c.hooks)) c.hooks[i] = { current: init };
      return c.hooks[i];
    },
  };

  const sandbox = {
    window: {
      __ModuleLoader__: { load(d) { modDef = d; } },
      addEventListener() {},
      removeEventListener() {},
      localStorage: {
        getItem(k) { return storage.has(k) ? storage.get(k) : null; },
        setItem(k, v) { storage.set(k, String(v)); },
        removeItem(k) { storage.delete(k); },
      },
    },
    console,
    structuredClone,
    setTimeout(fn, ms) { const id = nextTimer++; timers.set(id, { fn, ms, cleared: false }); return id; },
    clearTimeout(id) { const t = timers.get(id); if (t) t.cleared = true; },
  };
  if (options.fetch) sandbox.fetch = options.fetch;
  if (options.WebSocket) sandbox.WebSocket = options.WebSocket;
  if (options.URL) sandbox.URL = options.URL;
  vm.createContext(sandbox);
  const src = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  vm.runInContext(src, sandbox, { filename: 'client.js' });

  const plugin = modDef.factory((name) => {
    if (name === 'react') return React;
    throw new Error('unexpected require: ' + name);
  });
  const registered = [];
  plugin.apply({
    slots: {
      inject(owner, cb) { cb(); },
      register(options, component) { registered.push({ options, component }); return () => {}; },
    },
  });
  const main = registered.find((r) => r.options.name === 'main');
  const GamePage = main.component;

  function render() {
    let hooks = instances.get(GamePage);
    if (!hooks) { hooks = []; instances.set(GamePage, hooks); }
    const ctx = { hooks, cursor: 0, effects: [] };
    current = ctx;
    const tree = GamePage({});
    current = null;
    for (const e of ctx.effects) {
      const cleanup = e.fn();
      if (typeof cleanup === 'function') hooks[e.index].cleanup = cleanup;
    }
    return tree;
  }

  return { render, timers, storage };
}

function walk(node, visit) {
  if (node == null || typeof node === 'boolean') return;
  if (Array.isArray(node)) { node.forEach((n) => walk(n, visit)); return; }
  if (typeof node === 'string' || typeof node === 'number') { visit({ text: String(node) }); return; }
  // 函数组件（RulesModal / RoleLibraryModal）没有 hooks，直接展开
  if (typeof node.type === 'function') { walk(node.type(node.props || {}), visit); return; }
  visit(node);
  if (node.children) walk(node.children, visit);
}

function textOf(tree) {
  const parts = [];
  walk(tree, (n) => { if (n.text) parts.push(n.text); });
  return parts.join(' ');
}

test('初始渲染、翻牌定色与 AI 应手', () => {
  const harness = buildHarness();

  const tree1 = harness.render();
  const text1 = textOf(tree1);
  assert.ok(text1.includes('工兵司令团'));
  assert.ok(text1.includes('先手'));
  for (const word of ['铁路', '行营', '山界', '前线', '大本营']) {
    assert.ok(text1.includes(word), '棋盘/图例应包含：' + word);
  }
  assert.ok(text1.includes('你 · Gemini · 常规') && text1.includes('AI · DeepSeek · 常规'), '默认角色：Gemini vs DeepSeek');
  const roleNames = [];
  walk(tree1, (n) => { if (n.type === 'div' && n.props.className === 'gbs-role-name') roleNames.push(textOf(n)); });
  assert.deepEqual(roleNames, ['Gemini', 'DeepSeek'], '角色下方只显示图片名称，不带你/AI 前缀');
  assert.ok(!text1.includes('animation: gbs-idle') && !text1.includes('@keyframes gbs-idle') && !text1.includes('animation: gbs-talk') && !text1.includes('@keyframes gbs-talk'), '角色立绘不再晃动');
  const classes1 = [];
  walk(tree1, (n) => { if (n.props && typeof n.props.className === 'string') classes1.push(n.props.className); });
  assert.ok(classes1.includes('gbs-rail-ties'), '铁路加深并画出枕木');
  assert.ok(classes1.includes('gbs-hq-label'), '大本营标注文字');
  assert.ok(classes1.includes('gbs-band-sub-light'), '山界/前线写明确（可通行/不可通行）');
  const buttons = [];
  walk(tree1, (n) => { if (n.type === 'button') buttons.push(n); });
  const cells = buttons.filter((b) => String(b.props.className || '').includes('gbs-cell'));
  assert.equal(cells.length, 60, '应有 60 个棋盘格子');
  assert.equal(cells.filter((b) => b.props['aria-label'] === '暗棋').length, 50, '开局 50 枚暗棋');

  // 玩家翻开第一枚暗棋
  const firstHidden = cells.find((b) => b.props['aria-label'] === '暗棋');
  firstHidden.props.onClick();
  const tree2 = harness.render();
  const text2 = textOf(tree2);
  assert.ok(text2.includes('你的阵营是'), '首翻后应提示阵营：' + text2.slice(0, 200));
  assert.ok(text2.includes('AI 思考中'), '翻牌后轮到 AI');
  assert.ok(text2.includes('正在深度思考...'), 'AI 思考时角色气泡应显示思考文案');
  assert.ok(harness.storage.has('gbs.game.v2.luzhanqi'), '对局写入 localStorage');

  // 执行 AI 的定时应手
  const pending = [...harness.timers.entries()].filter(([, t]) => !t.cleared && t.ms === 620);
  assert.ok(pending.length >= 1, 'AI 应手定时器已排程');
  pending[pending.length - 1][1].fn();
  const tree3 = harness.render();
  const text3 = textOf(tree3);
  assert.ok(text3.includes('轮到你'), 'AI 应手后回到玩家回合：' + text3.slice(0, 200));
  const buttons3 = [];
  walk(tree3, (n) => { if (n.type === 'button') buttons3.push(n); });
  const cells3 = buttons3.filter((b) => String(b.props.className || '').includes('gbs-cell'));
  assert.equal(cells3.length, 60);
  assert.ok(!text3.includes('正在深度思考...'), 'AI 应手后思考气泡消失');
});

test('规则按钮打开弹窗，关闭按钮收起', () => {
  const harness = buildHarness();
  let tree = harness.render();
  const findButton = (t, label) => {
    const found = [];
    walk(t, (n) => { if (n.type === 'button' && textOf(n).includes(label)) found.push(n); });
    return found[0];
  };

  const open = findButton(tree, '规则说明');
  assert.ok(open, '存在规则说明按钮');
  open.props.onClick();
  tree = harness.render();
  const opened = textOf(tree);
  assert.ok(opened.includes('规则 · 工兵司令团'), '弹窗已显示');
  assert.ok(opened.includes('山界') && opened.includes('铁路'), '规则包含棋盘标记说明');

  const close = findButton(tree, '关闭');
  assert.ok(close, '存在关闭按钮');
  close.props.onClick();
  tree = harness.render();
  assert.ok(!textOf(tree).includes('规则 · 工兵司令团'), '弹窗已关闭');
});

test('棋盘背景：水墨宣纸 / 富春山居 / 千里江山 / 古木纹，切换并保存', () => {
  const harness = buildHarness();
  let tree = harness.render();
  const findButton = (t, label) => {
    const found = [];
    walk(t, (n) => { if (n.type === 'button' && textOf(n).includes(label)) found.push(n); });
    return found[0];
  };
  const findBoard = (t) => {
    let found = null;
    walk(t, (n) => { if (!found && n.type === 'div' && n.props.className === 'gbs-board') found = n; });
    return found;
  };

  for (const name of ['水墨宣纸', '富春山居', '千里江山', '古木纹']) {
    assert.ok(findButton(tree, name), '应有棋盘背景选项：' + name);
  }
  const defaultBg = String(findBoard(tree).props.style.background || '');
  assert.ok(defaultBg.length > 0 && !defaultBg.includes('data:image/webp'), '默认为水墨宣纸（代码渐变）');

  findButton(tree, '富春山居').props.onClick();
  tree = harness.render();
  assert.ok(String(findBoard(tree).props.style.background).includes('data:image/webp'), '富春山居使用内嵌山水背景');
  assert.equal(harness.storage.get('gbs.board.v1'), 'fuchun', '背景选择已保存');

  findButton(tree, '千里江山').props.onClick();
  tree = harness.render();
  assert.ok(String(findBoard(tree).props.style.background).includes('data:image/webp'), '千里江山使用内嵌山水背景');
  assert.equal(harness.storage.get('gbs.board.v1'), 'qianli');

  findButton(tree, '古木纹').props.onClick();
  tree = harness.render();
  assert.ok(String(findBoard(tree).props.style.background).includes('data:image/webp'), '古木纹使用内嵌木纹背景');
  assert.equal(harness.storage.get('gbs.board.v1'), 'wood');
});

test('角色库：从 Atlas 角色中选择、切换 Q 版并保存', () => {
  const harness = buildHarness();
  let tree = harness.render();
  const findButton = (t, label) => {
    const found = [];
    walk(t, (n) => { if (n.type === 'button' && textOf(n).includes(label)) found.push(n); });
    return found[0];
  };

  findButton(tree, '打开角色库').props.onClick();
  tree = harness.render();
  const opened = textOf(tree);
  assert.ok(opened.includes('角色库'), '弹窗已显示');
  for (const name of ['DeepSeek', 'ChatGPT', 'Claude', 'Gemini', '通义千问', 'Kimi', '智谱 GLM', 'Grok']) {
    assert.ok(opened.includes(name), '角色库应包含 ' + name);
  }
  assert.ok(opened.includes('常规比例') && opened.includes('Q版'), '提供常规比例与 Q版');
  assert.ok(opened.includes('ApprenTice') && opened.includes('CC BY-NC-SA 4.0'), '显示素材署名与许可');

  findButton(tree, 'AI 的角色').props.onClick();
  tree = harness.render();
  findButton(tree, 'Q版').props.onClick();
  tree = harness.render();
  findButton(tree, 'Claude').props.onClick();
  tree = harness.render();
  assert.ok(textOf(tree).includes('AI · Claude · Q版'), 'AI 角色已换为 Claude Q版');
  assert.ok(textOf(tree).includes('你 · Gemini · 常规'), '玩家角色不受影响');

  let webp = 0;
  walk(tree, (n) => { if (n.type === 'img' && String(n.props.src || '').startsWith('data:image/webp')) webp++; });
  assert.ok(webp >= 8, '角色素材以 WebP data URL 内嵌，实际 ' + webp);
  assert.ok(harness.storage.has('gbs.roles.v1'), '角色选择已保存');

  findButton(tree, '关闭').props.onClick();
  tree = harness.render();
  assert.ok(!textOf(tree).includes('角色素材：'), '角色库弹窗已关闭');
});

test('AI 模型：在窗口中选择 DSH 已有模型，AI 走棋会调用该模型', async () => {
  const calls = [];
  const fetchMock = async (url, init) => {
    const u = String(url);
    const body = init && init.body ? JSON.parse(init.body) : null;
    calls.push({ url: u, method: (init && init.method) || 'GET', body });
    if (u.includes('/gongbing-siling/models')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          providers: [{ id: 'deepseek-account', name: 'DeepSeek' }, { id: 'empty-provider', name: '空目录' }],
          models: [{ provider: 'deepseek-account', providerName: 'DeepSeek', id: 'deepseek-flash', name: 'DeepSeek Flash', description: '快速模型' }],
          errors: [{ provider: 'empty-provider', providerName: '空目录', message: '未配置凭据' }],
        }),
      };
    }
    if (u.includes('/gongbing-siling/ai-move')) {
      return { ok: true, status: 200, json: async () => ({ text: '{"action": 0}' }) };
    }
    throw new Error('unexpected fetch: ' + u);
  };
  const harness = buildHarness({ fetch: fetchMock });
  let tree = harness.render();
  const findButton = (t, label) => {
    const found = [];
    walk(t, (n) => { if (n.type === 'button' && textOf(n).includes(label)) found.push(n); });
    return found[0];
  };
  assert.ok(textOf(tree).includes('内置启发式（不调用模型）'), '默认使用内置策略');

  findButton(tree, '选择 AI 模型').props.onClick();
  tree = harness.render();
  await new Promise((resolve) => setTimeout(resolve, 10));
  tree = harness.render();
  const opened = textOf(tree);
  assert.ok(opened.includes('DeepSeek Flash'), '模型窗口显示当前可用模型');
  assert.ok(opened.includes('deepseek-flash'), '显示模型 ID');
  assert.ok(opened.includes('未配置凭据'), '无法读取的提供方显示原因');

  findButton(tree, 'DeepSeek Flash').props.onClick();
  tree = harness.render();
  assert.ok(textOf(tree).includes('DeepSeek · DeepSeek Flash'), '侧栏显示所选模型');
  assert.ok(harness.storage.has('gbs.aiModel.v1'), '模型选择已保存');

  const hiddenButtons = [];
  walk(tree, (n) => {
    if (n.type === 'button' && String(n.props.className || '').includes('gbs-cell') && n.props['aria-label'] === '暗棋') hiddenButtons.push(n);
  });
  hiddenButtons[0].props.onClick();
  tree = harness.render();
  const pending = [...harness.timers.entries()].filter(([, t]) => !t.cleared && t.ms === 620);
  assert.ok(pending.length >= 1, 'AI 应手已排程');
  await pending[pending.length - 1][1].fn();
  tree = harness.render();
  const moveCall = calls.find((c) => c.url.includes('/gongbing-siling/ai-move'));
  assert.ok(moveCall, 'AI 走棋调用了模型代理');
  assert.equal(moveCall.method, 'POST');
  assert.equal(moveCall.body.provider, 'deepseek-account');
  assert.equal(moveCall.body.model, 'deepseek-flash');
  assert.ok(String(moveCall.body.prompt).includes('当前棋盘'), '提示词包含棋盘信息');
  assert.ok(!textOf(tree).includes('AI 思考中'), '模型应手后回到玩家回合');
});

test('AI 模型调用失败时自动退回内置策略并提示', async () => {
  const fetchMock = async (url) => {
    if (String(url).includes('/gongbing-siling/models')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          providers: [{ id: 'deepseek-account', name: 'DeepSeek' }],
          models: [{ provider: 'deepseek-account', providerName: 'DeepSeek', id: 'deepseek-flash', name: 'DeepSeek Flash' }],
          errors: [],
        }),
      };
    }
    if (String(url).includes('/gongbing-siling/ai-move')) {
      return { ok: false, status: 502, json: async () => ({ error: '模型调用失败：AUTH' }) };
    }
    throw new Error('unexpected fetch');
  };
  const harness = buildHarness({ fetch: fetchMock });
  let tree = harness.render();
  const findButton = (t, label) => {
    const found = [];
    walk(t, (n) => { if (n.type === 'button' && textOf(n).includes(label)) found.push(n); });
    return found[0];
  };
  findButton(tree, '选择 AI 模型').props.onClick();
  tree = harness.render();
  await new Promise((resolve) => setTimeout(resolve, 10));
  tree = harness.render();
  findButton(tree, 'DeepSeek Flash').props.onClick();
  tree = harness.render();
  const hiddenButtons = [];
  walk(tree, (n) => {
    if (n.type === 'button' && String(n.props.className || '').includes('gbs-cell') && n.props['aria-label'] === '暗棋') hiddenButtons.push(n);
  });
  hiddenButtons[0].props.onClick();
  tree = harness.render();
  const pending = [...harness.timers.entries()].filter(([, t]) => !t.cleared && t.ms === 620);
  assert.ok(pending.length >= 1, 'AI 应手已排程');
  await pending[pending.length - 1][1].fn();
  tree = harness.render();
  const text = textOf(tree);
  assert.ok(text.includes('AI 模型调用失败，已改用内置策略'), '显示失败提示');
  assert.ok(text.includes('模型调用失败：AUTH'), '提示包含失败原因');
  assert.ok(!text.includes('AI 思考中'), '仍用内置策略完成 AI 应手');
});

test('游戏盒子：默认工兵司令团，可切换中国象棋/五子棋，单机对弈与存档保持', () => {
  const harness = buildHarness();
  const collect = (t, pred) => { const out = []; walk(t, (n) => { if (pred(n)) out.push(n); }); return out; };
  const findButton = (t, label) => { const found = []; walk(t, (n) => { if (n.type === 'button' && textOf(n).includes(label)) found.push(n); }); return found[0]; };
  const findTab = (t, name) => collect(t, (n) => n.type === 'button' && n.props.role === 'tab' && textOf(n) === name)[0];
  const byClass = (t, cls) => collect(t, (n) => n.props && String(n.props.className || '').includes(cls));
  let tree = harness.render();
  assert.ok(textOf(tree).includes('游戏盒子'), '标题为游戏盒子');
  assert.deepEqual(collect(tree, (n) => n.type === 'button' && n.props.role === 'tab').map((b) => textOf(b)), ['工兵司令团', '中国象棋', '五子棋']);
  assert.equal(findTab(tree, '工兵司令团').props['aria-selected'], 'true', '默认选中工兵司令团');
  assert.equal(byClass(tree, 'gbs-cell').length, 60);
  assert.ok(textOf(tree).includes('工兵司令团 · 军棋陆战棋 · 翻棋'));

  // 切换到中国象棋
  findTab(tree, '中国象棋').props.onClick();
  tree = harness.render();
  assert.equal(findTab(tree, '中国象棋').props['aria-selected'], 'true');
  assert.ok(textOf(tree).includes('中国象棋 · 楚河汉界 · 红先黑后'));
  assert.ok(textOf(tree).includes('你 · Gemini · 常规') && textOf(tree).includes('AI · DeepSeek · 常规'), '角色选择保持');
  assert.ok(findButton(tree, '打开角色库') && findButton(tree, '选择 AI 模型') && textOf(tree).includes('棋盘背景'), '角色库/模型选择/背景保持');
  let xqCells = byClass(tree, 'gbs-xq-cell');
  assert.equal(xqCells.length, 90, '象棋 9×10 个交叉点');
  assert.equal(xqCells.filter((b) => String(b.props['aria-label']).startsWith('红')).length, 16);
  assert.equal(xqCells.filter((b) => String(b.props['aria-label']).startsWith('黑')).length, 16);
  assert.equal(harness.storage.get('gbs.gameId.v1'), 'xiangqi');
  assert.ok(harness.storage.has('gbs.game.v2.xiangqi'));

  // 红兵前进一格（选中 → 高亮格 → 落子），AI 应手
  xqCells.find((b) => b.props['aria-label'] === '红兵').props.onClick();
  tree = harness.render();
  assert.ok(textOf(tree).includes('已选中「兵」'), '选中红兵');
  const xqTargets = byClass(tree, 'gbs-xq-target');
  assert.equal(xqTargets.length, 1, '开局红兵只能向前一步');
  xqTargets[0].props.onClick();
  tree = harness.render();
  assert.ok(textOf(tree).includes('AI 思考中'), '红方走完后 AI 思考');
  let pending = [...harness.timers.entries()].filter(([, t]) => !t.cleared && t.ms === 620).pop();
  assert.ok(pending, 'AI 已排程');
  pending[1].fn();
  tree = harness.render();
  assert.ok(textOf(tree).includes('轮到你'), 'AI 应手后轮到玩家');
  assert.equal(JSON.parse(harness.storage.get('gbs.game.v2.xiangqi')).game.ply, 2, '象棋 AI 应手完成');

  // 切换到五子棋
  findTab(tree, '五子棋').props.onClick();
  tree = harness.render();
  assert.ok(textOf(tree).includes('五子棋 · 15 路棋盘 · 五子连珠'));
  assert.ok(textOf(tree).includes('你 · Gemini · 常规') && findButton(tree, '选择 AI 模型'), '五子棋保持角色/模型');
  assert.equal(byClass(tree, 'gbs-gm-cell').length, 225, '五子棋 15×15 个交叉点');
  assert.equal(byClass(tree, 'gbs-gm-stone').length, 0);
  assert.equal(harness.storage.get('gbs.gameId.v1'), 'gomoku');
  byClass(tree, 'gbs-gm-cell').find((b) => b.props['aria-label'] === 'H8 空位').props.onClick();
  tree = harness.render();
  assert.ok(textOf(tree).includes('AI 思考中'));
  assert.equal(byClass(tree, 'gbs-gm-black').length, 1, '玩家落下一颗黑子');
  pending = [...harness.timers.entries()].filter(([, t]) => !t.cleared && t.ms === 620).pop();
  assert.ok(pending, 'AI 已排程（五子棋）');
  pending[1].fn();
  tree = harness.render();
  assert.ok(textOf(tree).includes('轮到你'));
  assert.equal(byClass(tree, 'gbs-gm-white').length, 1, 'AI 落下一颗白子');
  assert.equal(JSON.parse(harness.storage.get('gbs.game.v2.gomoku')).game.ply, 2, '五子棋 AI 应手完成');

  // 切回工兵司令团：旧存档还在
  findTab(tree, '工兵司令团').props.onClick();
  tree = harness.render();
  assert.equal(byClass(tree, 'gbs-cell').length, 60, '切回后仍是工兵司令团 60 格');
  assert.equal(byClass(tree, 'gbs-cell').filter((b) => b.props['aria-label'] === '暗棋').length, 50);
  assert.equal(harness.storage.get('gbs.gameId.v1'), 'luzhanqi');
});

test('游戏盒子：象棋与五子棋沿用 AI 模型选择，提示词按各自规则生成', async () => {
  const calls = [];
  const fetchMock = async (url, init) => {
    const u = String(url);
    const body = init && init.body ? JSON.parse(init.body) : null;
    calls.push({ url: u, method: (init && init.method) || 'GET', body });
    if (u.includes('/gongbing-siling/models')) {
      return { ok: true, status: 200, json: async () => ({ providers: [{ id: 'deepseek-account', name: 'DeepSeek' }], models: [{ provider: 'deepseek-account', providerName: 'DeepSeek', id: 'deepseek-flash', name: 'DeepSeek Flash' }], errors: [] }) };
    }
    if (u.includes('/gongbing-siling/ai-move')) return { ok: true, status: 200, json: async () => ({ text: '{"action": 0}' }) };
    throw new Error('unexpected fetch: ' + u);
  };
  const harness = buildHarness({ fetch: fetchMock });
  const collect = (t, pred) => { const out = []; walk(t, (n) => { if (pred(n)) out.push(n); }); return out; };
  const findButton = (t, label) => { const found = []; walk(t, (n) => { if (n.type === 'button' && textOf(n).includes(label)) found.push(n); }); return found[0]; };
  const findTab = (t, name) => collect(t, (n) => n.type === 'button' && n.props.role === 'tab' && textOf(n) === name)[0];
  const byClass = (t, cls) => collect(t, (n) => n.props && String(n.props.className || '').includes(cls));
  const nextAiTimer = () => [...harness.timers.entries()].filter(([, t]) => !t.cleared && t.ms === 620).pop();

  let tree = harness.render();
  findTab(tree, '中国象棋').props.onClick();
  tree = harness.render();
  findButton(tree, '选择 AI 模型').props.onClick();
  tree = harness.render();
  await new Promise((resolve) => setTimeout(resolve, 10));
  tree = harness.render();
  findButton(tree, 'DeepSeek Flash').props.onClick();
  tree = harness.render();
  assert.ok(textOf(tree).includes('DeepSeek · DeepSeek Flash'), '象棋沿用模型选择');

  byClass(tree, 'gbs-xq-cell').find((b) => b.props['aria-label'] === '红兵').props.onClick();
  tree = harness.render();
  byClass(tree, 'gbs-xq-target')[0].props.onClick();
  tree = harness.render();
  let pending = nextAiTimer();
  assert.ok(pending, '象棋模型应手已排程');
  await pending[1].fn();
  tree = harness.render();
  let moveCall = calls.filter((c) => c.url.includes('/gongbing-siling/ai-move')).pop();
  assert.ok(moveCall, '象棋 AI 走棋调用 Host 模型代理');
  assert.equal(moveCall.body.provider, 'deepseek-account');
  assert.equal(moveCall.body.model, 'deepseek-flash');
  const xqPrompt = String(moveCall.body.prompt);
  assert.ok(xqPrompt.includes('中国象棋') && xqPrompt.includes('合法动作共'), '象棋提示词');
  assert.ok(xqPrompt.includes('帅') && xqPrompt.includes('将') && xqPrompt.includes('r0'));
  assert.equal(JSON.parse(harness.storage.get('gbs.game.v2.xiangqi')).game.ply, 2, '象棋模型着法已执行');
  assert.ok(!textOf(tree).includes('AI 思考中'));

  findTab(tree, '五子棋').props.onClick();
  tree = harness.render();
  assert.ok(textOf(tree).includes('DeepSeek · DeepSeek Flash'), '五子棋沿用同一模型选择');
  byClass(tree, 'gbs-gm-cell').find((b) => b.props['aria-label'] === 'H8 空位').props.onClick();
  tree = harness.render();
  pending = nextAiTimer();
  assert.ok(pending, '五子棋模型应手已排程');
  await pending[1].fn();
  tree = harness.render();
  moveCall = calls.filter((c) => c.url.includes('/gongbing-siling/ai-move')).pop();
  assert.ok(moveCall);
  const gmPrompt = String(moveCall.body.prompt);
  assert.ok(gmPrompt.includes('五子棋') && gmPrompt.includes('合法落点共') && gmPrompt.includes('A1'), '五子棋提示词');
  assert.ok(gmPrompt.includes('●') && gmPrompt.includes('○'), '五子棋棋盘记号');
  assert.equal(JSON.parse(harness.storage.get('gbs.game.v2.gomoku')).game.ply, 2, '五子棋模型着法已执行');
  assert.ok(!textOf(tree).includes('AI 思考中'));
});

test('联机端到端：玩家 A/B 通过真实联机服务器走棋，观战者只读，暗棋保持隐藏', async () => {
  assert.equal(typeof WebSocket, 'function', '需要 Node 22 的内置 WebSocket');
  const app = createOnlineServer({});
  const addr = await app.listen(0, '127.0.0.1');
  const wsBase = `ws://127.0.0.1:${addr.port}`;
  const makeHarness = () => buildHarness({ fetch: globalThis.fetch, WebSocket: globalThis.WebSocket, URL: globalThis.URL });
  const findButton = (t, label) => {
    const found = [];
    walk(t, (n) => { if (n.type === 'button' && textOf(n).includes(label)) found.push(n); });
    return found[0];
  };
  const findInput = (t, placeholderPart) => {
    const found = [];
    walk(t, (n) => { if (n.type === 'input' && String(n.props.placeholder || '').includes(placeholderPart)) found.push(n); });
    return found[0];
  };
  const setInput = (h, placeholderPart, value) => {
    const input = findInput(h.render(), placeholderPart);
    assert.ok(input, '找不到输入框：' + placeholderPart);
    input.props.onChange({ target: { value } });
    return h.render();
  };
  const click = (h, label) => {
    const btn = findButton(h.render(), label);
    assert.ok(btn, '找不到按钮：' + label);
    btn.props.onClick();
    return h.render();
  };
  const cellButtons = (t) => {
    const out = [];
    walk(t, (n) => { if (n.type === 'button' && String(n.props.className || '').includes('gbs-cell')) out.push(n); });
    return out;
  };
  const hiddenCells = (t) => cellButtons(t).filter((b) => b.props['aria-label'] === '暗棋');
  const waitFor = async (fn, label, ms = 8000) => {
    const start = Date.now();
    for (;;) {
      const value = fn();
      if (value) return value;
      if (Date.now() - start > ms) throw new Error('等待超时：' + label);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  };
  try {
    // ---- A: create room ----
    const ha = makeHarness();
    let ta = ha.render();
    assert.ok(textOf(ta).includes('联机对战'), '单机界面有联机入口');
    ta = click(ha, '联机对战');
    assert.ok(textOf(ta).includes('创建房间') && textOf(ta).includes('加入房间'), '应进入联机大厅');
    setInput(ha, 'ws://', wsBase);
    setInput(ha, '你的昵称', '甲');
    click(ha, '创建房间');
    const code = await waitFor(() => {
      const t = ha.render();
      let node = null;
      walk(t, (n) => { if (!node && n.props && n.props.className === 'gbs-room-code') node = n; });
      if (!node) return null;
      const c = textOf(node).replace(/\s+/g, '').trim();
      return c.length === 6 ? c : null;
    }, 'A 创建房间并显示房间码');
    await waitFor(() => textOf(ha.render()).includes('已连接'), 'A WebSocket 认证完成');
    assert.ok(textOf(ha.render()).includes('正在等待对手') || textOf(ha.render()).includes('等待加入'), 'A 看到等待对手界面');

    // ---- B: join with the room code ----
    const hb = makeHarness();
    hb.render();
    click(hb, '联机对战');
    setInput(hb, 'ws://', wsBase);
    setInput(hb, '你的昵称', '乙');
    setInput(hb, '输入 6 位房间码', code);
    click(hb, '加入房间');
    await waitFor(() => {
      const txt = textOf(hb.render());
      return txt.includes('等待对手走棋') || txt.includes('轮到你');
    }, 'B 加入房间后进入棋盘');
    await waitFor(() => {
      const txt = textOf(ha.render());
      return txt.includes('你是先手') && hiddenCells(ha.render()).length === 50;
    }, 'A 收到开局状态并先手');

    // ---- A flips first hidden cell -> turn B ----
    hiddenCells(ha.render())[0].props.onClick();
    ha.render();
    await waitFor(() => textOf(ha.render()).includes('等待对手走棋'), 'A 翻牌后轮到 B');
    await waitFor(() => textOf(hb.render()).includes('轮到你'), 'B 收到 A 的翻牌并轮到自己');
    assert.equal(hiddenCells(ha.render()).length, 49);
    assert.equal(hiddenCells(hb.render()).length, 49);

    // ---- B flips -> turn A; both see the same public state ----
    hiddenCells(hb.render())[0].props.onClick();
    hb.render();
    await waitFor(() => textOf(ha.render()).includes('轮到你'), 'A 收到 B 的翻牌并轮到自己');
    await waitFor(() => hiddenCells(ha.render()).length === 48, 'A 的界面同步为 48 枚暗棋');
    await waitFor(() => hiddenCells(hb.render()).length === 48, 'B 的界面同步为 48 枚暗棋');

    // ---- C: joins as spectator (both seats taken) ----
    const hc = makeHarness();
    hc.render();
    click(hc, '联机对战');
    setInput(hc, 'ws://', wsBase);
    setInput(hc, '输入 6 位房间码', code);
    click(hc, '加入房间');
    await waitFor(() => textOf(hc.render()).includes('观战中'), 'C 以观战者身份进入');
    const tc = hc.render();
    assert.ok(textOf(tc).includes('观战者'), 'C 的侧栏显示观战者');
    assert.equal(cellButtons(tc).filter((b) => String(b.props.className || '').includes('gbs-clickable')).length, 0, '观战者不能操作');
    assert.equal(hiddenCells(tc).length, 48, '观战者看到与玩家相同的公开局面');

    await app.close();
  } catch (err) {
    try { await app.close(); } catch (_err) { /* ignore */ }
    throw err;
  }
});

test('游戏盒子联机端到端：房主可选五子棋/中国象棋，加入者跟随房主游戏，观战只读', async () => {
  assert.equal(typeof WebSocket, 'function');
  const app = createOnlineServer({});
  const addr = await app.listen(0, '127.0.0.1');
  const wsBase = `ws://127.0.0.1:${addr.port}`;
  const makeHarness = () => buildHarness({ fetch: globalThis.fetch, WebSocket: globalThis.WebSocket, URL: globalThis.URL });
  const collect = (t, pred) => { const out = []; walk(t, (n) => { if (pred(n)) out.push(n); }); return out; };
  const findButtonExact = (t, label) => collect(t, (n) => n.type === 'button' && textOf(n).trim() === label)[0];
  const findInput = (t, placeholderPart) => collect(t, (n) => n.type === 'input' && String(n.props.placeholder || '').includes(placeholderPart))[0];
  const setInput = (h, placeholderPart, value) => {
    const input = findInput(h.render(), placeholderPart);
    assert.ok(input, '找不到输入框：' + placeholderPart);
    input.props.onChange({ target: { value } });
    return h.render();
  };
  const click = (h, label) => {
    const btn = findButtonExact(h.render(), label);
    assert.ok(btn, '找不到按钮：' + label);
    btn.props.onClick();
    return h.render();
  };
  const byClass = (t, cls) => collect(t, (n) => n.props && String(n.props.className || '').includes(cls));
  const waitFor = async (fn, label, ms = 8000) => {
    const start = Date.now();
    for (;;) {
      const value = fn();
      if (value) return value;
      if (Date.now() - start > ms) throw new Error('等待超时：' + label);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  };
  const readCode = (h) => {
    const node = collect(h.render(), (n) => n.props && n.props.className === 'gbs-room-code')[0];
    if (!node) return null;
    const c = textOf(node).replace(/\s+/g, '').trim();
    return c.length === 6 ? c : null;
  };
  try {
    // ================= 五子棋 =================
    const ha = makeHarness();
    ha.render();
    click(ha, '联机对战');
    click(ha, '五子棋');
    assert.ok(textOf(ha.render()).includes('15 路棋盘 · 五子连珠'), '大厅选择五子棋后显示对应规则摘要');
    setInput(ha, 'ws://', wsBase);
    click(ha, '创建房间');
    const gmCode = await waitFor(() => readCode(ha), '五子棋房主拿到房间码');
    await waitFor(() => textOf(ha.render()).includes('已连接') && textOf(ha.render()).includes('五子棋'), '五子棋房主连接并显示游戏');
    const hb = makeHarness();
    hb.render();
    click(hb, '联机对战');
    setInput(hb, 'ws://', wsBase);
    setInput(hb, '输入 6 位房间码', gmCode);
    click(hb, '加入房间');
    await waitFor(() => {
      const t = hb.render();
      return byClass(t, 'gbs-gm-cell').length === 225 && textOf(t).includes('等待对手走棋');
    }, 'B 自动跟随五子棋并进入棋盘');
    await waitFor(() => {
      const t = ha.render();
      return byClass(t, 'gbs-gm-cell').length === 225 && textOf(t).includes('轮到你');
    }, 'A 收到五子棋开局');
    assert.equal(byClass(ha.render(), 'gbs-gm-stone').length, 0);

    // A 黑子在 H8（中心）
    byClass(ha.render(), 'gbs-gm-cell').find((b) => b.props['aria-label'] === 'H8 空位').props.onClick();
    ha.render();
    await waitFor(() => textOf(hb.render()).includes('轮到你') && byClass(hb.render(), 'gbs-gm-stone').length === 1, 'B 收到 A 的落子并轮到自己');
    assert.equal(byClass(hb.render(), 'gbs-gm-black').length, 1);
    // B 白子在 H9
    byClass(hb.render(), 'gbs-gm-cell').find((b) => b.props['aria-label'] === 'H9 空位').props.onClick();
    hb.render();
    await waitFor(() => {
      const t = ha.render();
      return textOf(t).includes('轮到你') && byClass(t, 'gbs-gm-stone').length === 2;
    }, 'A 收到 B 的落子');
    assert.equal(byClass(ha.render(), 'gbs-gm-black').length, 1);
    assert.equal(byClass(ha.render(), 'gbs-gm-white').length, 1);
    // C 观战
    const hc = makeHarness();
    hc.render();
    click(hc, '联机对战');
    setInput(hc, 'ws://', wsBase);
    setInput(hc, '输入 6 位房间码', gmCode);
    click(hc, '加入房间');
    await waitFor(() => {
      const t = hc.render();
      return textOf(t).includes('观战中') && byClass(t, 'gbs-gm-cell').length === 225 && byClass(t, 'gbs-gm-stone').length === 2;
    }, 'C 自动跟随五子棋进入观战');
    assert.equal(byClass(hc.render(), 'gbs-gm-clickable').length, 0, '五子棋观战者不能落子');
    assert.ok(textOf(hc.render()).includes('观战者') && textOf(hc.render()).includes('五子棋'));

    // ================= 中国象棋 =================
    const ha2 = makeHarness();
    ha2.render();
    click(ha2, '联机对战');
    click(ha2, '中国象棋');
    setInput(ha2, 'ws://', wsBase);
    click(ha2, '创建房间');
    const xqCode = await waitFor(() => readCode(ha2), '象棋房主拿到房间码');
    await waitFor(() => textOf(ha2.render()).includes('已连接') && textOf(ha2.render()).includes('中国象棋'), '象棋房主连接并显示游戏');
    const hb2 = makeHarness();
    hb2.render();
    click(hb2, '联机对战');
    setInput(hb2, 'ws://', wsBase);
    setInput(hb2, '输入 6 位房间码', xqCode);
    click(hb2, '加入房间');
    await waitFor(() => {
      const t = hb2.render();
      return byClass(t, 'gbs-xq-cell').length === 90 && textOf(t).includes('等待对手走棋');
    }, 'B 自动跟随中国象棋并进入棋盘');
    await waitFor(() => {
      const t = ha2.render();
      return byClass(t, 'gbs-xq-cell').length === 90 && textOf(t).includes('轮到你');
    }, 'A 收到象棋开局');
    assert.equal(byClass(ha2.render(), 'gbs-xq-cell').filter((b) => String(b.props['aria-label']).startsWith('红')).length, 16);

    // A 红兵从 r6c0 前进到 r5c0
    byClass(ha2.render(), 'gbs-xq-cell').find((b) => b.props['aria-label'] === '红兵').props.onClick();
    ha2.render();
    let targets = byClass(ha2.render(), 'gbs-xq-target');
    assert.equal(targets.length, 1, '联机象棋：红兵只有一个前进口');
    targets[0].props.onClick();
    ha2.render();
    await waitFor(() => textOf(hb2.render()).includes('轮到你') && byClass(hb2.render(), 'gbs-xq-cell').length === 90, 'B 收到红兵前进并轮到自己');
    // B 黑卒从 r3c0 前进到 r4c0
    byClass(hb2.render(), 'gbs-xq-cell').find((b) => b.props['aria-label'] === '黑卒').props.onClick();
    hb2.render();
    targets = byClass(hb2.render(), 'gbs-xq-target');
    assert.equal(targets.length, 1, '联机象棋：黑卒只有一个前进口');
    targets[0].props.onClick();
    hb2.render();
    await waitFor(() => {
      const t = ha2.render();
      return textOf(t).includes('轮到你') && byClass(t, 'gbs-xq-cell').length === 90;
    }, 'A 收到黑卒前进并轮到自己');
    await waitFor(() => textOf(ha2.render()).includes('对手的「卒」') && textOf(ha2.render()).includes('r4c0'), 'A 的上一步显示 B 的卒走到 r4c0');

    // C 观战象棋
    const hc2 = makeHarness();
    hc2.render();
    click(hc2, '联机对战');
    setInput(hc2, 'ws://', wsBase);
    setInput(hc2, '输入 6 位房间码', xqCode);
    click(hc2, '加入房间');
    await waitFor(() => {
      const t = hc2.render();
      return textOf(t).includes('观战中') && byClass(t, 'gbs-xq-cell').length === 90;
    }, 'C 自动跟随中国象棋进入观战');
    assert.equal(byClass(hc2.render(), 'gbs-xq-clickable').length, 0, '象棋观战者不能操作');
    assert.ok(textOf(hc2.render()).includes('观战者') && textOf(hc2.render()).includes('中国象棋'));

    await app.close();
  } catch (err) {
    try { await app.close(); } catch (_err) { /* ignore */ }
    throw err;
  }
});
