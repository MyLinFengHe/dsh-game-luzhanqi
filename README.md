# 工兵司令团 · dsh-game-luzhanqi

**DeepSeek Harness（DSH）插件**：军棋陆战棋翻棋，单机人机对战。从侧边栏打开棋盘，和 AI 轮流翻棋、走棋。

## 功能

- **陆战棋翻棋**：5 列 × 12 行，50 枚暗棋；首翻定色；翻棋 / 走棋二选一；吃子、行营保护、铁路（工兵可拐弯）、工兵挖雷、炸弹同归于尽、夺旗获胜。
- **AI 对弈**：
  - 默认使用**内置启发式 AI**，不调用任何模型，离线可玩；
  - 侧栏「AI 引擎 → 选择 AI 模型」可改用 **DSH 当前已经配置的模型**（动态读取 DSH 的模型目录）；
  - 只发送已翻开的棋盘信息与合法动作，模型返回 `{"action": 编号}`；失败 / 超时 / 非法返回自动退回内置策略，并在侧栏提示。
- **AI 娘角色库**：8 个角色（DeepSeek、ChatGPT、Claude、Gemini、通义千问、Kimi、智谱 GLM、Grok）× 常规 / Q 版立绘，左右两侧独立选择，图片下方只显示角色名。
- **棋盘背景**：水墨宣纸（默认）、富春山居、千里江山、古木纹。
- **水墨棋盘**：带枕木的铁路、金色行营、赭色大本营、橙框前线 / 墨绿山界；规则说明弹窗。
- **自动存档**：对局、角色、棋盘背景、AI 模型选择保存在浏览器 `localStorage`。

## 安装

前提：已安装 DSH；使用模型走棋需要 DSH 里已有可用的模型提供方（不选模型也能离线玩）。安装**不需要 Node/npm**，`client.js` 已预构建，角色与背景图已内嵌。

### 方式一：直接从 GitHub 安装（推荐）

在 DSH 的 **Plugins → Add plugin** 输入：

```text
github:MyLinFengHe/dsh-game-luzhanqi
```

或者让 agent / 命令行执行：

```text
plugin_manager action=install_bundle target="github:MyLinFengHe/dsh-game-luzhanqi"
```

### 方式二：本地克隆后安装

```sh
git clone https://github.com/MyLinFengHe/dsh-game-luzhanqi.git
```

然后在 DSH 的 **Plugins** 页面选择该目录；或者让 agent 执行：

```text
plugin_manager action=install_bundle target=<克隆目录的绝对路径>
```

安装完成后刷新 DSH 页面，左侧栏会出现「**工兵司令团**」。

> 如果升级了插件版本，在 Plugins 页面禁用再启用即可加载新前端模块；Host 代码变化后如未生效，请重启 DSH。

## 使用

1. 侧边栏点击「工兵司令团」打开游戏。
2. 先手翻一枚暗棋，颜色就是你的阵营；AI 执另一色。
3. 每回合翻一枚暗棋，或点己方已翻开的棋子再点绿色高亮格移动。
4. 吃掉对方军旗或让对方无棋可走即获胜。

**AI 模型**：侧栏「AI 引擎」→「选择 AI 模型」。默认是「内置启发式（不调用模型）」；选中模型后，AI 回合会调用该模型（消耗 DSH 中对应账号/API 额度），并把已翻开的棋盘、规则摘要和合法动作编号发给它。模型选择会记住；也可随时切回内置策略。

**角色库**：侧栏「打开角色库」→ 选择「我的角色 / AI 的角色」→「常规比例 / Q 版」→ 点角色。

**棋盘背景**：侧栏「棋盘背景」直接切换四种背景。

## 兼容性

- 需要 DSH 的 Host 提供 `webServer`、`connection`、`llm` 三个服务（DSH Web / 桌面版的标准组合）。
- 角色图片与棋盘背景均为内嵌 data URL，不请求外部图库。
- 不选 AI 模型时完全离线；选模型后的请求走 DSH 自身的模型服务与鉴权。
- 不支持联机对战、账号好友、音效、复盘、独立骨骼动画。

## 开发

```sh
# 重新生成 client.js（改了 src/ 或 assets/ 后）
node build.mjs

# 运行全部测试（规则 / Host 路由 / 客户端模块 / UI / AI 模型）
node --test tests/engine.test.mjs tests/client-bundle.test.mjs tests/ui-render.test.mjs tests/host.test.mjs
```

只依赖 Node.js（无需安装 npm 依赖）。

### 结构

| 路径 | 作用 |
| --- | --- |
| `index.js` | Host 半区：`GET /gongbing-siling/models`、`POST /gongbing-siling/ai-move`（带连接鉴权，使用 `ctx.llm`） |
| `src/engine.js` | 规则引擎 |
| `src/ai.js` | 启发式 AI（默认引擎与兜底） |
| `src/ui.js` | React 界面（`React.createElement`） |
| `assets/characters/` | 16 张角色立绘（WebP） |
| `assets/backgrounds/` | 3 张棋盘背景（WebP） |
| `build.mjs` | 把规则、AI、UI、内嵌图片打包成 `client.js` |
| `tests/` | 引擎、客户端模块、UI、Host 路由测试 |
| `docs/DETAIL.md` | 插件详情页（安装后在 Plugins 中可读） |
| `THIRD_PARTY_NOTICES.md` | 素材来源与许可 |

## 许可

- **角色立绘**：ApprenTice（[Apprentice-Geo/AI-Fanworks](https://github.com/Apprentice-Geo/AI-Fanworks/tree/ee1f5176710f3bcfd60ee5cb0af00f77ed96748e/ApprenTice/AI-Girls-and-Chibis)），经 [AI Girls Atlas](https://github.com/HABAI182/ai-girls-atlas) 索引，**CC BY-NC-SA 4.0**（署名、非商业、相同方式共享）。本仓库内做了等比缩小、转 WebP、内嵌。角色是非官方同人拟人形象。
- **棋盘背景**：富春山居图（元 · 黄公望）、千里江山图（宋 · 王希孟）为 Wikimedia Commons 的 Public Domain；古木纹为 ambientCG Wood051（CC0 1.0）。
- 因角色素材包含 CC BY-NC-SA 4.0，请勿将本插件整体用于商业用途；需要商用请自行替换角色图片与背景并遵守各素材许可。

详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
