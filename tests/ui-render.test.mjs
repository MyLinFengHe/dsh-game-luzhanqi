// 界面冒烟测试：用极简 React 运行时渲染真实 client.js，模拟“翻棋 → AI 应手”
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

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
  assert.ok(harness.storage.has('gbs.game.v1'), '对局写入 localStorage');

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
  assert.ok(opened.includes('规则（本作采用）'), '弹窗已显示');
  assert.ok(opened.includes('山界') && opened.includes('铁路'), '规则包含棋盘标记说明');

  const close = findButton(tree, '关闭');
  assert.ok(close, '存在关闭按钮');
  close.props.onClick();
  tree = harness.render();
  assert.ok(!textOf(tree).includes('规则（本作采用）'), '弹窗已关闭');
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
