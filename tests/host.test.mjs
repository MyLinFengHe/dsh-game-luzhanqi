// Host 半区测试：模型目录路由与 AI 走棋的 LLM 代理路由（mock ctx.llm / webServer）
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../index.js';

function makeRes() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(name, value) { this.headers[String(name).toLowerCase()] = value; },
    end(chunk) {
      if (chunk !== undefined) this.body += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
    },
  };
}

function makeReq({ method = 'GET', headers = {}, body } = {}) {
  return {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    resume() {},
    async *[Symbol.asyncIterator]() {
      if (body !== undefined) yield Buffer.from(body);
    },
  };
}

function setup(opts = {}) {
  const routes = new Map();
  const ctx = {
    effect(fn) {
      return fn();
    },
    webServer: {
      register(route) {
        routes.set(route.path, route);
        return () => routes.delete(route.path);
      },
    },
    llm: {
      listProviders: () => opts.providers || [{ id: 'deepseek-account', name: 'DeepSeek' }],
      listModels: async (provider) => {
        if (opts.listModels) return opts.listModels(provider);
        return [{ provider, id: 'deepseek-flash', name: 'DeepSeek Flash' }];
      },
      stream: (options) => {
        if (opts.stream) return opts.stream(options);
        return (async function* () {
          yield { type: 'text-delta', index: 0, text: '{"action": 0}' };
          yield { type: 'finish', reason: { kind: 'stop' } };
        })();
      },
    },
    connection: opts.connection || { requestRejection: () => undefined },
  };
  apply(ctx);
  return { routes, ctx };
}

test('Host：/gongbing-siling/models 返回当前 provider 与模型，并保留失败信息', async () => {
  const { routes } = setup({
    providers: [{ id: 'deepseek-account', name: 'DeepSeek' }, { id: 'broken', name: 'Broken' }],
    listModels: async (provider) => {
      if (provider === 'broken') throw new Error('未配置凭据');
      return [{ provider, id: 'deepseek-flash', name: 'DeepSeek Flash', description: '快速' }];
    },
  });
  const res = makeRes();
  await routes.get('/gongbing-siling/models').handler(makeReq(), res);
  assert.equal(res.statusCode, 200);
  assert.match(res.headers['content-type'], /application\/json/);
  const data = JSON.parse(res.body);
  assert.deepEqual(data.providers, [{ id: 'deepseek-account', name: 'DeepSeek' }, { id: 'broken', name: 'Broken' }]);
  assert.equal(data.models.length, 1);
  assert.equal(data.models[0].provider, 'deepseek-account');
  assert.equal(data.models[0].providerName, 'DeepSeek');
  assert.equal(data.models[0].id, 'deepseek-flash');
  assert.equal(data.models[0].name, 'DeepSeek Flash');
  assert.equal(data.models[0].description, '快速');
  assert.deepEqual(data.errors, [{ provider: 'broken', providerName: 'Broken', message: '未配置凭据' }]);
});

test('Host：模型目录路由与走棋路由都经过连接鉴权，并限制方法', async () => {
  const denied = setup({ connection: { requestRejection: () => 401 } });
  for (const path of ['/gongbing-siling/models', '/gongbing-siling/ai-move']) {
    const res = makeRes();
    await denied.routes.get(path).handler(makeReq({ method: path.endsWith('models') ? 'GET' : 'POST', body: '{}' }), res);
    assert.equal(res.statusCode, 401);
    assert.equal(res.body, '');
  }

  const allowed = setup();
  const badModelsMethod = makeRes();
  await allowed.routes.get('/gongbing-siling/models').handler(makeReq({ method: 'POST' }), badModelsMethod);
  assert.equal(badModelsMethod.statusCode, 405);
  assert.equal(badModelsMethod.headers.allow, 'GET');

  const badMoveMethod = makeRes();
  await allowed.routes.get('/gongbing-siling/ai-move').handler(makeReq({ method: 'GET' }), badMoveMethod);
  assert.equal(badMoveMethod.statusCode, 405);
  assert.equal(badMoveMethod.headers.allow, 'POST');
});

test('Host：/gongbing-siling/ai-move 通过 ctx.llm.stream 调用所选模型并返回文本', async () => {
  let captured = null;
  const { routes } = setup({
    stream: (options) => {
      captured = options;
      return (async function* () {
        yield { type: 'text-delta', index: 0, text: '{"action":' };
        yield { type: 'text-delta', index: 0, text: ' 2}' };
        yield { type: 'finish', reason: { kind: 'stop' } };
      })();
    },
  });
  const body = JSON.stringify({
    provider: 'deepseek-account',
    model: 'deepseek-flash',
    system: 'SYS',
    prompt: 'PROMPT',
    maxTokens: 500,
  });
  const res = makeRes();
  await routes.get('/gongbing-siling/ai-move').handler(makeReq({ method: 'POST', body }), res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(res.body), { text: '{"action": 2}' });
  assert.equal(captured.provider, 'deepseek-account');
  assert.equal(captured.model, 'deepseek-flash');
  assert.equal(captured.system, 'SYS');
  assert.equal(captured.temperature, 0.2);
  assert.equal(captured.maxTokens, 500);
  assert.deepEqual(captured.messages, [{ role: 'user', content: [{ type: 'text', text: 'PROMPT' }] }]);
});

test('Host：走棋路由拒绝非法请求，并把模型失败转成 502 错误信息', async () => {
  const { routes } = setup({
    stream: () => (async function* () {
      yield { type: 'text-delta', index: 0, text: 'oops' };
      yield { type: 'finish', reason: { kind: 'error', failure: { code: 'AUTH', message: 'bad key' } } };
    })(),
  });
  const handler = routes.get('/gongbing-siling/ai-move').handler;

  const unknownProvider = makeRes();
  await handler(makeReq({ method: 'POST', body: JSON.stringify({ provider: 'nope', model: 'm', prompt: 'p' }) }), unknownProvider);
  assert.equal(unknownProvider.statusCode, 400);
  assert.match(JSON.parse(unknownProvider.body).error, /未知的模型提供方/);

  const unknownModel = makeRes();
  await handler(makeReq({ method: 'POST', body: JSON.stringify({ provider: 'deepseek-account', model: 'not-listed', prompt: 'p' }) }), unknownModel);
  assert.equal(unknownModel.statusCode, 400);
  assert.match(JSON.parse(unknownModel.body).error, /不在当前可用模型列表/);

  const noPrompt = makeRes();
  await handler(makeReq({ method: 'POST', body: JSON.stringify({ provider: 'deepseek-account', model: 'deepseek-flash', prompt: '  ' }) }), noPrompt);
  assert.equal(noPrompt.statusCode, 400);
  assert.match(JSON.parse(noPrompt.body).error, /缺少 prompt/);

  const wrongType = makeRes();
  await handler(makeReq({ method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' }), wrongType);
  assert.equal(wrongType.statusCode, 415);

  const badJson = makeRes();
  await handler(makeReq({ method: 'POST', body: 'not json' }), badJson);
  assert.equal(badJson.statusCode, 400);

  // 超过 64 KiB 的请求体
  const huge = makeRes();
  const hugeBody = JSON.stringify({ provider: 'deepseek-account', model: 'deepseek-flash', prompt: 'x'.repeat(70 * 1024) });
  await handler(makeReq({ method: 'POST', body: hugeBody }), huge);
  assert.equal(huge.statusCode, 413);

  const streamError = makeRes();
  await handler(makeReq({ method: 'POST', body: JSON.stringify({ provider: 'deepseek-account', model: 'deepseek-flash', prompt: 'p' }) }), streamError);
  assert.equal(streamError.statusCode, 502);
  assert.match(JSON.parse(streamError.body).error, /bad key/);
});
