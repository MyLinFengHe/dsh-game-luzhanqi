# 游戏盒子 · 工兵司令团 · dsh-game-luzhanqi

**DeepSeek Harness（DSH）插件**：一个棋类**游戏盒子**，默认打开「**工兵司令团**」（军棋陆战棋翻棋），顶部可切换「**中国象棋**」「**五子棋**」。三款游戏都支持**单机人机对战**、**DSH 模型走棋**和**联机对战（2 人下棋 + 最多 2 人观战）**，并共用 AI 娘角色库、棋盘背景与联机大厅。

## 功能

- **三款可切换游戏（默认工兵司令团）**：
  - **工兵司令团（陆战棋翻棋）**：5 列 × 12 行，50 枚暗棋；首翻定色；翻棋 / 走棋二选一；行营保护、铁路（工兵可拐弯）、工兵挖雷、炸弹同归于尽、夺旗获胜。
  - **中国象棋**：9 列 × 10 行，红先黑后；车、马（别马腿）、相/象（塞象眼不过河）、仕/士、帅/将（九宫、将帅照面禁着）、炮（隔子吃）、兵/卒（过河可横走）；被将军必须应将，将死或无合法着法判负。
  - **五子棋**：15 路 × 15 路，黑先白后；横、竖、斜任意方向先连成 5 子或以上获胜（无禁手）；棋盘下满判和。
- **规则说明按游戏切换**：侧栏「规则说明」会显示当前游戏的规则。
- **AI 对弈**：
  - 每款游戏都有**内置启发式 AI**（工兵司令团、中国象棋、五子棋各一套），不调用任何模型，离线可玩；
  - 侧栏「AI 引擎 → 选择 AI 模型」共用同一份模型选择：选中后，轮到 AI 时按**当前游戏的棋盘与合法动作**生成提示词并调用 **DSH 当前已经配置的模型**；
  - 模型返回 `{"action": 编号}`（编号是当前游戏合法动作列表的下标）；失败 / 超时 / 非法返回自动退回该游戏的内置策略，并在侧栏提示。
- **联机对战**：
  - 大厅里**由房主选择游戏**（工兵司令团 / 中国象棋 / 五子棋），加入者自动跟随房主的游戏；
  - 每个房间 2 个玩家座位 + 最多 2 个观战席；服务器权威判定该游戏的规则；
  - 工兵司令团：只广播已翻开的信息（暗棋不泄露颜色/种类/seed）；象棋、五子棋为明棋，广播完整公开局面；
  - 带版本号防止乱序/重复操作，非法动作不改状态；断线自动重连，刷新后可凭本机凭证回到原座位；可认输、投票再来一局。
- **AI 娘角色库（三款游戏共用）**：8 个角色（DeepSeek、ChatGPT、Claude、Gemini、通义千问、Kimi、智谱 GLM、Grok）× 常规 / Q 版立绘，左右两侧独立选择，图片下方只显示角色名；对局中有角色气泡。
- **棋盘背景（三款游戏共用）**：水墨宣纸（默认）、富春山居、千里江山、古木纹。
- **自动存档**：每款游戏的单机对局分别保存（`gbs.game.v2.<gameId>`），当前选中的游戏保存在 `gbs.gameId.v1`；角色、棋盘背景、AI 模型选择各自记住。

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

安装完成后刷新 DSH 页面，左侧栏会出现「**游戏盒子**」，打开后默认进入「工兵司令团」。

> 如果升级了插件版本，在 Plugins 页面禁用再启用即可加载新前端模块；Host 代码变化后如未生效，请重启 DSH。

## 使用

1. 侧边栏点击「游戏盒子」打开游戏，默认是 **工兵司令团**。
2. 顶部标签切换游戏：**工兵司令团 / 中国象棋 / 五子棋**；每款游戏分别存档，切回来会恢复上次进度。
3. 操作：
   - **工兵司令团**：先手翻一枚暗棋，颜色就是你的阵营；之后每回合翻一枚暗棋，或点己方已翻开的棋子再点绿色高亮格移动。
   - **中国象棋**：你执红方先手，AI 执黑方；点己方棋子选中，再点绿色高亮格走棋；被将军时必须应将，将死或无棋可走即负。
   - **五子棋**：你执黑方先手，AI 执白方；点击空交叉点落子，横竖斜先连五者胜。

**AI 模型**：侧栏「AI 引擎」→「选择 AI 模型」。默认是「内置启发式（不调用模型）」；选中模型后，AI 回合会调用该模型（消耗 DSH 中对应账号/API 额度），并把当前游戏的棋盘、规则摘要和合法动作编号发给它。三款游戏共用这一份模型选择；也可随时切回内置策略。

**角色库**：侧栏「打开角色库」→ 选择「我的角色 / AI 的角色」→「常规比例 / Q 版」→ 点角色。切换游戏不会丢失角色选择。

**棋盘背景**：侧栏「棋盘背景」直接切换四种背景，三款游戏都适用。

### 联机对战

1. 在游戏顶部点「**联机对战**」，确认「联机服务器地址」（默认公共实例 `ws://47.86.42.152`，也可改填自己的服务器地址）。
2. 在大厅的「选择游戏」里选择要联机的游戏（**工兵司令团 / 中国象棋 / 五子棋**，由房主决定），点「创建房间」，把显示的 6 位房间码发给朋友。
3. 朋友也点「联机对战」，输入房间码后点「加入房间」——自动跟随房主选择的游戏；第二位玩家加入时对局立即开始。
4. 之后的第 3、4 位加入者自动成为**观战者**（只读，不能走棋、看不到暗棋），满 4 人（2 玩家 + 2 观战）后房间返回已满。
5. 座位 A（房主）先手：工兵司令团先翻开的颜色决定 A 的阵营；中国象棋 A 执红、B 执黑；五子棋 A 执黑、B 执白。
6. 对局中可「认输」；结束后两位玩家都点「再来一局」会按同一款游戏开始新一局。断线会自动重连；刷新页面后可在大厅点「继续上次房间」。

联机使用独立的房间会话（`localStorage` 的 `gbs.online.v1`），不会覆盖单机存档；联机对局不使用本地 AI 模型。

## 联机服务器

联机服务器代码在本仓库 [`server/`](server/) 目录，**零 npm 依赖**（只用 Node.js 内置模块），三款游戏的规则引擎与客户端共用 `src/` 里同一份代码：

```sh
# 直接运行（Node 22+）
PORT=8080 DATA_FILE=./server/data/rooms.json node server/index.js
```

或 Docker（构建上下文为仓库根目录）：

```sh
docker build -f server/Dockerfile -t dsh-game-luzhanqi-online:1.2.0 .
docker run -d --name luzhanqi-online --restart unless-stopped \
  -p 80:8080 -v luzhanqi-data:/data dsh-game-luzhanqi-online:1.2.0
```

- 容器内监听 `8080`，上面映射到宿主机 `80`；玩家用 `ws://<服务器IP或域名>`（不写端口，或写映射后的端口）作为服务器地址。
- 需要云服务器安全组开放对应端口（例如 80），22 只放自己的 IP。
- 数据保存在 `DATA_FILE`（默认容器内 `/data/rooms.json`）；`/data` 挂载为 volume 可在重启后恢复房间（含房间所选游戏）。结束/闲置超过 30 分钟的房间会被清理。
- 生产使用建议在前面加 HTTPS/WSS（域名 + 反向代理证书），并把大厅的服务器地址改成 `wss://你的域名`；直接 `ws://` 仅建议测试阶段使用。
- HTTP：`POST /api/rooms`（参数 `{nickname, game}`，`game` 可选 `luzhanqi`（默认）/ `xiangqi` / `gomoku`）、`POST /api/rooms/join`、`GET /health`；WebSocket：`/ws`（首帧 `{"type":"auth","token":"..."}`）。

## 兼容性

- 需要 DSH 的 Host 提供 `webServer`、`connection`、`llm` 三个服务（DSH Web / 桌面版的标准组合）。
- 角色图片与棋盘背景均为内嵌 data URL，不请求外部图库。
- 不选 AI 模型、不玩联机时完全离线；选模型后的请求走 DSH 自身的模型服务与鉴权。
- 联机需要浏览器能访问联机服务器的 HTTP/WebSocket 端口；房间最多 2 人下棋 + 2 人观战。
- 暂不支持账号/好友、聊天、观战回放、音效、独立骨骼动画；中国象棋暂不计算和棋（长将/长捉等循环未做特殊判罚），五子棋无禁手。

## 开发

```sh
# 重新生成 client.js（改了 src/ 或 assets/ 后）
node build.mjs

# 运行插件测试（规则 / 三款游戏规则与 AI / Host 路由 / 客户端模块 / UI / AI 模型 / 联机 UI 端到端）
node --test tests/engine.test.mjs tests/gamebox.test.mjs tests/client-bundle.test.mjs tests/ui-render.test.mjs tests/host.test.mjs

# 运行联机服务器测试（房间逻辑 + 真实 WebSocket 集成）
node --test server/test/hub.test.mjs server/test/integration.test.mjs
```

只依赖 Node.js（无需安装 npm 依赖）。

### 结构

| 路径 | 作用 |
| --- | --- |
| `index.js` | Host 半区：`GET /gongbing-siling/models`、`POST /gongbing-siling/ai-move`（带连接鉴权，使用 `ctx.llm`；三款游戏共用） |
| `src/engine.js` | 工兵司令团（陆战棋翻棋）规则引擎（客户端与服务端共用） |
| `src/ai.js` | 工兵司令团启发式 AI |
| `src/luzhanqi.js` | 工兵司令团适配器：统一游戏接口 + 脱敏公开视图 |
| `src/xiangqi.js` | 中国象棋规则引擎 + 启发式 AI + 适配器 |
| `src/gomoku.js` | 五子棋规则引擎 + 启发式 AI + 适配器 |
| `src/online.js` | 联机客户端：房间创建/加入、WebSocket 认证、自动重连、视图映射 |
| `src/ui.js` | React 界面（游戏盒子标签、三款棋盘、联机大厅/等待/观战、角色库、模型选择、背景） |
| `server/` | 零依赖联机房间服务器（`index.js` HTTP+WS 入口、`hub.js` 房间权威状态、`games.js` 游戏注册、`ws.js` WebSocket 实现、`Dockerfile`、测试） |
| `assets/characters/` | 16 张角色立绘（WebP） |
| `assets/backgrounds/` | 3 张棋盘背景（WebP） |
| `build.mjs` | 把三款规则/AI、联机客户端、UI、内嵌图片打包成 `client.js` |
| `tests/` | 引擎、游戏盒子规则、客户端模块、UI、Host 路由、联机 UI 端到端测试 |
| `docs/DETAIL.md` | 插件详情页（安装后在 Plugins 中可读） |
| `THIRD_PARTY_NOTICES.md` | 素材来源与许可 |

## 许可

- **角色立绘**：ApprenTice（[Apprentice-Geo/AI-Fanworks](https://github.com/Apprentice-Geo/AI-Fanworks/tree/ee1f5176710f3bcfd60ee5cb0af00f77ed96748e/ApprenTice/AI-Girls-and-Chibis)），经 [AI Girls Atlas](https://github.com/HABAI182/ai-girls-atlas) 索引，**CC BY-NC-SA 4.0**（署名、非商业、相同方式共享）。本仓库内做了等比缩小、转 WebP、内嵌。角色是非官方同人拟人形象。
- **棋盘背景**：富春山居图（元 · 黄公望）、千里江山图（宋 · 王希孟）为 Wikimedia Commons 的 Public Domain；古木纹为 ambientCG Wood051（CC0 1.0）。
- 因角色素材包含 CC BY-NC-SA 4.0，请勿将本插件整体用于商业用途；需要商用请自行替换角色图片与背景并遵守各素材许可。
- 中国象棋、五子棋规则实现为本项目原创（标准公开规则），无额外第三方素材。

详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
