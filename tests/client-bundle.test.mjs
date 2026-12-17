// 冒烟测试：确认打包后的 client.js 能被模块加载器接受，并注册侧栏入口与主面板
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8');

test('client.js 加载、注册侧栏入口与主面板，并渲染图标', () => {
  let def;
  const sandbox = { window: { __ModuleLoader__: { load(d) { def = d; } } } };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'client.js' });

  assert.ok(def, '模块已注册');
  assert.equal(def.id, 'dsh-game-luzhanqi');

  const fakeReact = { createElement: (...args) => ({ args }) };
  const plugin = def.factory((name) => {
    assert.equal(name, 'react');
    return fakeReact;
  });

  assert.deepEqual(Array.from(plugin.inject), ['slots']);
  assert.equal(typeof plugin.apply, 'function');

  const registered = [];
  const ctx = {
    slots: {
      inject(owner, callback) { assert.ok(owner); callback(); },
      register(options, component) { registered.push({ options, component }); return () => {}; },
    },
  };
  plugin.apply(ctx);

  const main = registered.find((r) => r.options.name === 'main');
  const side = registered.find((r) => r.options.name === 'sidebar.panellist');
  assert.ok(main, '注册了 main 面板');
  assert.equal(main.options.key, 'gongbing-siling');
  assert.equal(typeof main.component, 'function');
  assert.ok(side, '注册了 sidebar.panellist 入口');
  assert.equal(side.options.id, 'gongbing-siling');
  assert.equal(side.options.label(), '工兵司令团');
  assert.equal(typeof side.component, 'function');

  const icon = side.component({ size: 18, active: false });
  assert.ok(icon, '图标可渲染');
});
