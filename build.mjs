// 打包：规则引擎 + AI（工兵司令团 / 象棋 / 五子棋）+ 联机客户端 + UI + 内嵌角色立绘（WebP data URL）→ 浏览器模块 client.js
// 无需任何构建期 npm 依赖，只需要 Node.js。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const pkg = JSON.parse(read('package.json'));

const strip = (src) => src
  .replace(/import\s+[\s\S]*?from\s+['"][^'"]+['"];?/g, '')
  .replace(/^\s*export\s+(?=(async\s+)?(function|const|let|var|class)\b)/gm, '')
  .replace(/^\s*export\s*\{[^}]*\}\s*;?\s*$/gm, '');

// 角色立绘（ApprenTice，CC BY-NC-SA 4.0）与棋盘背景（公有领域山水画 / CC0 木纹）压成 WebP 后内嵌，运行时不联网
const readWebpDir = (rel) => {
  const dir = path.join(root, rel);
  const map = {};
  if (!fs.existsSync(dir)) return map;
  for (const f of fs.readdirSync(dir).sort()) {
    if (!f.endsWith('.webp')) continue;
    map[f.slice(0, -5)] = 'data:image/webp;base64,' + fs.readFileSync(path.join(dir, f)).toString('base64');
  }
  return map;
};
const images = readWebpDir(path.join('assets', 'characters'));
const backgrounds = readWebpDir(path.join('assets', 'backgrounds'));
const assetsCode = `const GBS_CHARACTER_IMAGES = ${JSON.stringify(images)};\nconst GBS_BOARD_IMAGES = ${JSON.stringify(backgrounds)};`;

const body = [
  assetsCode,
  strip(read('src/engine.js')),
  strip(read('src/ai.js')),
  strip(read('src/luzhanqi.js')),
  strip(read('src/xiangqi.js')),
  strip(read('src/gomoku.js')),
  strip(read('src/online.js')),
  strip(read('src/ui.js')),
].join('\n\n');

const out = `/* 由 build.mjs 生成：规则引擎 + AI + UI + 内嵌角色素材（ApprenTice · CC BY-NC-SA 4.0，详见 THIRD_PARTY_NOTICES.md），请勿手改 */
window.__ModuleLoader__.load({
  id: ${JSON.stringify(pkg.name)},
  factory(require) {
    'use strict';
    const React = require('react');

${body}

    return clientPlugin;
  },
});
`;

fs.writeFileSync(path.join(root, 'client.js'), out);
console.log('built client.js (' + out.length + ' chars, images=' + Object.keys(images).length + ')');
