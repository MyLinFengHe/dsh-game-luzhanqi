# 第三方素材与许可（角色立绘）

本插件的角色立绘来自 **AI Girls Atlas** 收录的 **ApprenTice** 系列：

- 索引/资料库：[HABAI182/ai-girls-atlas](https://github.com/HABAI182/ai-girls-atlas)
- 原始作者：ApprenTice（[Apprentice-Geo/AI-Fanworks](https://github.com/Apprentice-Geo/AI-Fanworks/tree/ee1f5176710f3bcfd60ee5cb0af00f77ed96748e/ApprenTice/AI-Girls-and-Chibis)）
- 原始文件（`assets/apprentice/<角色>/apprentice-*-girl.png` 与 `*-chibi.png`）：
  DeepSeek、ChatGPT、Claude、Gemini、Qwen、Kimi、GLM、Grok 各一组，共 16 张（常规比例 + Q 版）。
- 许可：**CC BY-NC-SA 4.0**（[许可摘要](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans)）。
  使用条件：署名、**非商业**、改编作品需以相同许可共享。
- 本插件内所做的改动：等比缩小到高 760px，转码为 WebP（质量 82），以 data URL 形式内嵌进 `client.js`；未改动画面内容。`assets/characters/` 目录保留这些 WebP 文件以便重新构建。
- 这些角色是对各 AI 产品的非官方同人拟人化形象，与相关公司无隶属、背书或授权关系；产品名称、商标归各自权利人。

在游戏界面中统一以「角色素材：ApprenTice（Apprentice-Geo / AI-Fanworks）· CC BY-NC-SA 4.0；索引：AI Girls Atlas」署名。

> 注：早先版本使用的 AI 服装参考图库 / 二次元造型库 / 脸型库素材与程序化 3D 人物已全部移除，插件不再包含它们的代码或图片。

## 棋盘背景

侧栏「棋盘背景」中可选的四套背景：

- **水墨宣纸**：代码生成的纸面渐变与墨迹（无外部素材）。
- **富春山居**：元 · 黄公望《富春山居图》（局部）。来源 Wikimedia Commons：[Huang Gongwang. Dwelling in the Fuchun Mountains. detail. National Palace Museum, Taipei.jpg](https://commons.wikimedia.org/wiki/File:Huang_Gongwang._Dwelling_in_the_Fuchun_Mountains._detail._National_Palace_Museum,_Taipei.jpg)，**Public Domain**。本插件裁取局部、缩放到 800×1184、转 WebP 内嵌，并在显示时叠浅色纸面以保证棋子可读。
- **千里江山**：宋 · 王希孟《千里江山图》（局部）。来源 Wikimedia Commons：[Wang Ximeng - A Thousand Li of River (Start).jpg](https://commons.wikimedia.org/wiki/File:Wang_Ximeng_-_A_Thousand_Li_of_River_(Start).jpg)，**Public Domain**。同样裁取局部、缩放、转 WebP 内嵌并叠浅色纸面。
- **古木纹**：Wood051 贴图，来源 [ambientCG](https://ambientcg.com/view?id=Wood051)，**CC0 1.0**。缩放裁切、转 WebP 内嵌，叠浅色层。
