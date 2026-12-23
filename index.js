/**
 * Host half of the 游戏盒子 plugin (工兵司令团 / 中国象棋 / 五子棋).
 *
 * Two guarded HTTP routes for the browser game:
 *   GET  /gongbing-siling/models   — DSH's current provider/model catalog (no credentials exposed)
 *   POST /gongbing-siling/ai-move  — one-shot model call that lets the selected model pick a move
 *
 * The game AI is a normal one-shot `ctx.llm.stream()` call. No credentials, base URLs,
 * or other provider configuration are read or returned here; the DSH LLM service and
 * its adapters own authentication. Every route asks the browser connection service
 * for its Host/Origin and authentication rejection first (same fence as open-in-app).
 */
export const name = 'gongbing-siling';
export const inject = ['llm', 'webServer', 'connection'];

const MODELS_PATH = '/gongbing-siling/models';
const MOVE_PATH = '/gongbing-siling/ai-move';
const MAX_BODY_BYTES = 64 * 1024;
const MAX_PROMPT_CHARS = 24000;
const MAX_SYSTEM_CHARS = 8000;
const DEFAULT_MAX_TOKENS = 700;
const STREAM_TIMEOUT_MS = 45000;

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(payload));
}

function sendEmpty(res, status, allow) {
  res.statusCode = status;
  if (allow) res.setHeader('allow', allow);
  res.end();
}

function errorMessage(err) {
  if (!err) return '未知错误';
  return String(err.message || err);
}

/** Collect a bounded request body as UTF-8 text; null past the ceiling. */
async function readBoundedBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.byteLength;
    if (size > MAX_BODY_BYTES) {
      req.resume();
      return null;
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks, size).toString('utf8');
}

/** Browser trust fence: the connection service supplies 401/403, or undefined when allowed. */
function connectionRejection(ctx, req) {
  let conn;
  try {
    conn = Reflect.get(ctx, 'connection');
  } catch (_err) {
    return undefined;
  }
  if (!conn || typeof conn.requestRejection !== 'function') return undefined;
  try {
    return conn.requestRejection(req);
  } catch (_err) {
    return undefined;
  }
}

export function apply(ctx) {
  const rejected = (req, res) => {
    const rejection = connectionRejection(ctx, req);
    if (rejection === undefined) return false;
    sendEmpty(res, rejection);
    return true;
  };

  // ---- current DSH model catalog -----------------------------------------------------
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: MODELS_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) return;
      if (req.method !== 'GET') {
        sendEmpty(res, 405, 'GET');
        return;
      }
      try {
        const providers = ctx.llm.listProviders().map((p) => ({ id: p.id, name: p.name }));
        const models = [];
        const errors = [];
        for (const provider of providers) {
          try {
            const list = await ctx.llm.listModels(provider.id);
            for (const model of list) {
              models.push({
                provider: provider.id,
                providerName: provider.name,
                id: model.id,
                name: model.name,
                ...(typeof model.description === 'string' && model.description ? { description: model.description } : {}),
              });
            }
          } catch (err) {
            errors.push({ provider: provider.id, providerName: provider.name, message: errorMessage(err) });
          }
        }
        sendJson(res, 200, { providers, models, errors });
      } catch (err) {
        sendJson(res, 500, { error: '读取模型列表失败：' + errorMessage(err) });
      }
    },
  }));

  // ---- one-shot model call for one AI move -------------------------------------------
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: MOVE_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) return;
      if (req.method !== 'POST') {
        sendEmpty(res, 405, 'POST');
        return;
      }
      const contentType = String(req.headers['content-type'] || '').toLowerCase();
      if (!contentType.startsWith('application/json')) {
        sendJson(res, 415, { error: 'Content-Type 必须是 application/json' });
        return;
      }
      const raw = await readBoundedBody(req);
      if (raw === null) {
        sendJson(res, 413, { error: '请求体过大' });
        return;
      }
      let body;
      try {
        body = JSON.parse(raw);
      } catch (_err) {
        sendJson(res, 400, { error: '请求体不是有效的 JSON' });
        return;
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        sendJson(res, 400, { error: '请求体必须是 JSON 对象' });
        return;
      }
      const provider = typeof body.provider === 'string' ? body.provider : '';
      const model = typeof body.model === 'string' ? body.model : '';
      const prompt = typeof body.prompt === 'string' ? body.prompt : '';
      const system = typeof body.system === 'string' ? body.system : '';
      if (!provider || !model) {
        sendJson(res, 400, { error: '缺少 provider 或 model' });
        return;
      }
      if (!prompt.trim()) {
        sendJson(res, 400, { error: '缺少 prompt' });
        return;
      }
      if (prompt.length > MAX_PROMPT_CHARS || system.length > MAX_SYSTEM_CHARS) {
        sendJson(res, 413, { error: '提示词过长' });
        return;
      }
      const requestedMaxTokens = Number.isFinite(body.maxTokens) ? Math.floor(body.maxTokens) : DEFAULT_MAX_TOKENS;
      const maxTokens = Math.min(2000, Math.max(64, requestedMaxTokens));

      try {
        const providers = ctx.llm.listProviders();
        if (!providers.some((p) => p.id === provider)) {
          sendJson(res, 400, { error: '未知的模型提供方：' + provider });
          return;
        }
        let catalog;
        try {
          catalog = await ctx.llm.listModels(provider);
        } catch (err) {
          sendJson(res, 502, { error: '读取该提供方的模型目录失败：' + errorMessage(err) });
          return;
        }
        if (!catalog.some((m) => m.id === model)) {
          sendJson(res, 400, { error: '该模型不在当前可用模型列表中，请重新选择' });
          return;
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), STREAM_TIMEOUT_MS);
        let text = '';
        let failure = null;
        try {
          const stream = ctx.llm.stream({
            provider,
            model,
            ...(system ? { system } : {}),
            messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
            temperature: 0.2,
            maxTokens,
            signal: controller.signal,
          });
          for await (const chunk of stream) {
            if (chunk.type === 'text-delta') {
              text += chunk.text;
            } else if (chunk.type === 'finish' && chunk.reason
              && (chunk.reason.kind === 'error' || chunk.reason.kind === 'aborted')) {
              failure = chunk.reason;
            }
          }
        } finally {
          clearTimeout(timer);
        }
        if (failure) {
          const detail = failure.failure && (failure.failure.message || failure.failure.code);
          sendJson(res, 502, { error: '模型调用失败：' + (detail || failure.kind) });
          return;
        }
        if (!text.trim()) {
          sendJson(res, 502, { error: '模型没有返回文本' });
          return;
        }
        sendJson(res, 200, { text });
      } catch (err) {
        sendJson(res, 502, { error: '模型调用失败：' + errorMessage(err) });
      }
    },
  }));
}
