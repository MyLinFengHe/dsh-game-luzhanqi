# 工兵司令团 · dsh-game-luzhanqi

**DeepSeek Harness（DSH）插件**：军棋陆战棋翻棋，支持单机人机对战与**联机对战（2 人下棋 + 最多 2 人观战）**。从侧边栏打开棋盘，和 AI 轮流翻棋、走棋，或创建房间邀请朋友实时对战。

## 功能

- **陆战棋翻棋**：5 列 × 12 行，50 枚暗棋；首翻定色；翻棋 / 走棋二选一；吃子、行营保护、铁路（工兵可拐弯）、工兵挖雷、炸弹同归于尽、夺旗获胜。
- **AI 对弈**：
  - 默认使用**内置启发式 AI**，不调用任何模型，离线可玩；
  - 侧栏「AI 引擎 → 选择 AI 模型」可改用 **DSH 当前已经配置的模型**（动态读取 DSH 的模型目录）；
  - 只发送已翻开的棋盘信息与合法动作，模型返回 `{"action": 编号}`；失败 / 超时 / 非法返回自动退回内置策略，并在侧栏提示。
- **联机对战**：创建/加入房间；2 个玩家座位（房主先手，首翻定色）+ 最多 2 个观战席；服务器权威校验、只广播已翻开的信息（不泄露暗棋）；带版本号防乱序/重复操作；断线自动重连，刷新后可凭本机凭证回到原座位；可认输、投票再来一局。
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

### 联机对战

1. 在游戏顶部点「**联机对战**」，确认「联机服务器地址」（默认公共实例 `ws://47.86.42.152`，也可改填自己的服务器地址）。
2. 点「创建房间」，把显示的 6 位房间码发给朋友。
3. 朋友也点「联机对战」，输入房间码后点「加入房间」——第二位玩家加入时对局立即开始。
4. 之后的第 3、4 位加入者自动成为**观战者**（只读，不能走棋、看不到暗棋），满 4 人（2 玩家 + 2 观战）后房间返回已满。
5. 房主（玩家 A）先手；先翻开的棋子颜色就是 A 的阵营，B 执另一色。操作方式与单机相同：点暗棋翻开，或点己方已翻开的棋子再点绿色高亮格。
6. 对局中可「认输」；结束后两位玩家都点「再来一局」会开始新一局。断线会自动重连；刷新页面后可在大厅点「继续上次房间」。

联机时使用独立的房间会话（`localStorage` 的 `gbs.online.v1`），不会覆盖单机存档；联机模式不使用本地 AI 模型。

## 联机服务器

联机服务器代码在本仓库 [`server/`](server/) 目录，**零 npm 依赖**（只用 Node.js 内置模块），可独立部署：

```sh
# 直接运行（Node 22+）
PORT=8080 DATA_FILE=./server/data/rooms.json node server/index.js
```

或 Docker（构建上下文为仓库根目录）：

```sh
docker build -f server/Dockerfile -t dsh-game-luzhanqi-online .
docker run -d --name luzhanqi-online --restart unless-stopped \
  -p 80:8080 -v luzhanqi-data:/data dsh-game-luzhanqi-online
```

- 容器内监听 `8080`，上面映射到宿主机 `80`；玩家用 `ws://<服务器IP或域名>`（不写端口，或写映射后的端口）作为服务器地址。
- 需要云服务器安全组开放对应端口（例如 80），22 只放自己的 IP。
- 数据保存在 `DATA_FILE`（默认容器内 `/data/rooms.json`）；`/data` 挂载为 volume 可在重启后恢复房间。结束/闲置超过 30 分钟的房间会被清理。
- 生产使用建议在前面加 HTTPS/WSS（域名 + 反向代理证书），并把大厅的服务器地址改成 `wss://你的域名`；直接 `ws://` 仅建议测试阶段使用。
- HTTP：`POST /api/rooms`、`POST /api/rooms/join`、`GET /health`；WebSocket：`/ws`（首帧 `{"type":"auth","token":"..."}`）。

## 兼容性

- 需要 DSH 的 Host 提供 `webServer`、`connection`、`llm` 三个服务（DSH Web / 桌面版的标准组合）。
- 角色图片与棋盘背景均为内嵌 data URL，不请求外部图库。
- 不选 AI 模型、不玩联机时完全离线；选模型后的请求走 DSH 自身的模型服务与鉴权。
- 联机需要浏览器能访问联机服务器的 HTTP/WebSocket 端口；房间最多 2 人下棋 + 2 人观战。
- 暂不支持账号/好友、聊天、观战回放、音效、独立骨骼动画。

## 开发

```sh
# 重新生成 client.js（改了 src/ 或 assets/ 后）
node build.mjs

# 运行插件测试（规则 / Host 路由 / 客户端模块 / UI / AI 模型 / 联机 UI 端到端）
node --test tests/engine.test.mjs tests/client-bundle.test.mjs tests/ui-render.test.mjs tests/host.test.mjs

# 运行联机服务器测试（房间逻辑 + 真实 WebSocket 集成）
node --test server/test/hub.test.mjs server/test/integration.test.mjs
```

只依赖 Node.js（无需安装 npm 依赖）。

### 结构

| 路径 | 作用 |
| --- | --- |
| `index.js` | Host 半区：`GET /gongbing-siling/models`、`POST /gongbing-siling/ai-move`（带连接鉴权，使用 `ctx.llm`） |
| `src/engine.js` | 规则引擎（插件与联机服务端共用） |
| `src/ai.js` | 启发式 AI（单机默认引擎与兜底） |
| `src/online.js` | 联机客户端：房间创建/加入、WebSocket 认证、自动重连、视图映射 |
| `src/ui.js` | React 界面（单机 + 联机大厅/等待/棋盘/观战） |
| `server/` | 零依赖联机房间服务器（`index.js` HTTP+WS 入口、`hub.js` 房间权威状态、`ws.js` WebSocket 实现、`Dockerfile`、测试） |
| `assets/characters/` | 16 张角色立绘（WebP） |
| `assets/backgrounds/` | 3 张棋盘背景（WebP） |
| `build.mjs` | 把规则、AI、联机客户端、UI、内嵌图片打包成 `client.js` |
| `tests/` | 引擎、客户端模块、UI、Host 路由、联机 UI 端到端测试 |
| `docs/DETAIL.md` | 插件详情页（安装后在 Plugins 中可读） |
| `THIRD_PARTY_NOTICES.md` | 素材来源与许可 |

## 许可

- **角色立绘**：ApprenTice（[Apprentice-Geo/AI-Fanworks](https://github.com/Apprentice-Geo/AI-Fanworks/tree/ee1f5176710f3bcfd60ee5cb0af00f77ed96748e/ApprenTice/AI-Girls-and-Chibis)），经 [AI Girls Atlas](https://github.com/HABAI182/ai-girls-atlas) 索引，**CC BY-NC-SA 4.0**（署名、非商业、相同方式共享）。本仓库内做了等比缩小、转 WebP、内嵌。角色是非官方同人拟人形象。
- **棋盘背景**：富春山居图（元 · 黄公望）、千里江山图（宋 · 王希孟）为 Wikimedia Commons 的 Public Domain；古木纹为 ambientCG Wood051（CC0 1.0）。
- 因角色素材包含 CC BY-NC-SA 4.0，请勿将本插件整体用于商业用途；需要商用请自行替换角色图片与背景并遵守各素材许可。

详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
