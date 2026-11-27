# agy-plugin 迁移计划

> 参考工程：`../temp/antigravity-codex-theme`（antigravity-codex-theme 1.4.2）
> 目标工程：`agy-plugin`（本目录）
> 迁移范围：中文界面、上下文用量圆环、模型速率、插件设置页、字体设置、版本与更新；其余主题、额度、补全、SSH 不迁。

## 1. 目标与边界

`agy-plugin` 是一个通过 CDP 给 Google Antigravity 注入运行时的非官方本地插件，不修改应用安装包。

当前交付七个功能：

1. 中文界面：把 Antigravity 工作台里的英文文案、占位符、标题和 aria-label 就地替换为中文。
2. 上下文用量圆环：在输入框工具栏显示当前会话的上下文占用，悬停显示百分比。
3. 设置页：挂载到 Antigravity 原生 Settings，管理功能开关、上下文上限和通道。
4. 模型速率：在圆环旁显示 `tok/s`，悬停查看端到端、TTFT 和输出 token。
5. 字体设置：本机字体扫描，全局/分区配置 UI、对话、代码字体。
6. 版本与更新：GitHub 更新源、版本检查、SHA-256 校验更新与热重载。
7. 对话节点导航：左侧轮次短条、悬停预览、点击跳转。

首版不做：

- Codex 昼夜主题、自定义字体。
- 模型额度（5h / weekly）与额度面板。
- 逐轮 token 统计、状态灯、输入预测、SSH 远程。
- Windows / Linux 自启。

## 2. 参考工程分析

参考工程按“安装器 → daemon → 页面运行时”三层组织：

| 层 | 文件 | 作用 |
| --- | --- | --- |
| CLI | `install.mjs` | install / relaunch / doctor / verify / uninstall / build-manifest |
| 安装 | `core/installer/env.mjs` | 探测 Antigravity、补 `argv.json` 的 `remote-debugging-port`、检查活动页 |
| 安装 | `core/installer/cdp-launch.mjs` | 宿主进程探测与带 CDP 参数的重启 |
| 安装 | `core/installer/service.mjs` | macOS LaunchAgent、daemon 包装脚本、PID 清理 |
| 安装 | `core/installer/features.mjs` | 功能分组与运行时文件清单 |
| 安装 | `core/installer/manifest.mjs` | `core/` 文件 SHA-256 清单，供 doctor 发现漂移 |
| daemon | `core/daemon.mjs` | 常驻同步循环 |
| daemon | `core/daemon/cdp-bridge.mjs` | 发现 CDP 目标、确认宿主页、注入、推送数据 |
| daemon | `core/daemon/paths.mjs` | 通道端点、配置读取、运行时拼包、版本哈希 |
| 页面 | `core/runtime/00-head.js` | 清理旧注入、样式注入、公共变量 |
| 页面 | `core/runtime/60-i18n-engine.js` | 词典翻译、WeakMap 原文缓存、MutationObserver 增量扫描 |
| 页面 | `core/runtime/90-tail.js` | DOMContentLoaded 收尾 |
| 数据 | `core/daemon/protobuf.mjs` | 无依赖 protobuf wire 解析 |
| 数据 | `core/daemon/sqlite-metrics.mjs` | 只读会话库，计算上下文与 token 统计 |

关键机制：

- 注入包由 `paths.mjs` 在 daemon 内拼成单个 JS 字符串，尾部用 `__AG_BOOT_PAYLOAD__` 注入词典、CSS、配置和版本哈希。
- daemon 每 2.5 秒同步一次；版本变化时重新注入，新文档用 `Page.addScriptToEvaluateOnNewDocument` 预置。
- 页面侧只做 DOM 操作，不主动读文件。
- 上下文占比来自 Antigravity 会话库，不来自页面猜测：`~/.gemini/antigravity/conversations/<cascadeId>.db` 的 `gen_metadata` 表。
- `gen_metadata.data` 是 protobuf wire 数据：`ctx = in + cacheWrite + cacheRead`，上限取同一条记录里的 `maxCtx`。

## 3. 当前目录现状

本目录已有一份半成品骨架，已包含：

- `core/shared.mjs`、`core/identity.mjs`、`core/installer/*`、`core/daemon/*` 的基础设施。
- 只含汉化的 `core/runtime/00-head.js`、`90-tail.js`。
- `user/config.json`、`user/i18n.override.json`。

缺少：

- `install.mjs`、`scripts/check.mjs`、`core/i18n.json`、`core/runtime/60-i18n-engine.js`。
- 样式注入、上下文数据读取、圆环运行时。
- `tests/`、`core/manifest.json`、`README.md`、`docs/`。

处理原则：在现有骨架上补齐，不推翻已有注入、PID、LaunchAgent 和通道逻辑。

## 4. 迁移映射

| 目标文件 | 来源 | 处理 |
| --- | --- | --- |
| `core/i18n.json` | 参考 `core/i18n.json` | 原样迁移，后续按实际界面裁词 |
| `core/runtime/60-i18n-engine.js` | 参考同名文件 | 迁移；排除选择器加入圆环节点 |
| `core/daemon/protobuf.mjs` | 参考同名文件 | 原样迁移（零依赖 wire 解析） |
| `core/daemon/context-metrics.mjs` | 参考 `sqlite-metrics.mjs` 的上下文部分 | 新写精简版：只算 `ctx / maxCtx / pct` |
| `core/daemon/fonts.mjs` | 参考 `paths.mjs` 的字体扫描 | 新文件：SFNT 字体发现 |
| `core/daemon/updater.mjs` | 参考同名文件 | 参数化 GitHub 仓库，保留 SHA-256 校验与备份 |
| `core/daemon/cdp-bridge.mjs` | 参考同名文件 | 增加上下文推送循环；去掉额度、主题、设置 binding |
| `core/daemon/paths.mjs` | 参考同名文件 | 增加 CSS、圆环运行时、上下文配置 |
| `core/runtime/65-context-ring.js` | 无 | 新写：输入框定位、SVG 圆环、悬停提示 |
| `core/styles/00-context-ring.css` | 参考 `35-quota.css` 的 ring 片段 | 新写精简版 |
| `core/runtime/75-settings-ui.js` | 参考同名文件 | 精简版：原生 Settings 挂载、开关、上限、通道 |
| `core/runtime/80-turn-navigator.js` | 无（参考工程只翻译原生节点文案） | 新写：轮次提取、侧边短条、悬停卡片、滚动跳转 |
| `core/styles/10-settings-ui.css` | 参考 `45-settings-ui.css` | 精简版：导航、卡片、开关、分段控件 |
| `core/daemon/paths.mjs` 配置写入 | 参考 `sanitizeConfigPatch` / `updateUserConfig` | 适配三个模块与上下文/通道字段 |
| `install.mjs` | 参考同名文件 | 精简为 install / relaunch / doctor / verify / uninstall / build-manifest |
| `tests/*.test.mjs` | 参考测试风格 | 新写上下文计算、圆环渲染、打包、清单测试 |

## 5. 功能一：中文界面

实现方式沿用参考工程：

1. daemon 读取 `core/i18n.json`，合并 `user/i18n.override.json` 的精确覆盖。
2. 注入包把词典放进 `boot.i18nDict`。
3. 页面侧 `60-i18n-engine.js`：
   - 单遍 TreeWalker 扫描文本节点与 `title` / `placeholder` / `aria-label`。
   - 用 `WeakMap` 记录原文和最后写入值，避免重复翻译和误还原。
   - `MutationObserver` 增量扫描新节点。
   - 排除代码块、输入框、Markdown、用户消息和插件自身节点。
4. 关闭模块或卸载时，按原文缓存还原英文。

新增约束：

- 圆环节点、提示框加入 i18n 排除列表，禁止被词典二次翻译。
- 词典保留参考工程的模型名、思考强度等“不翻译”项。

## 6. 功能二：输入框上下文用量圆环

### 6.1 数据源（已实测）

本机 Antigravity 2.35.2 的会话库可以直接算出上下文：

```
ctx = inTok + cacheWrite + cacheRead
limit = maxCtx
pct = round(ctx / limit * 100)
```

实测一条最新记录：`ctx=276090`、`maxCtx=512000`、`pct=54`。

解析链路：

```
页面 cascadeId
  → daemon（CDP evaluate 取活动会话）
  → 读取 ~/.gemini/antigravity/conversations/<cid>.db（只读）
  → gen_metadata 最后一条 protobuf
  → { ctx, limit, pct, model }
  → CDP evaluate window.__ag_context_apply(payloads)
  → 输入框圆环
```

### 6.2 页面定位

- 输入框选择器沿用 `#antigravity.agentSidePanelInputBox`。
- 会话 ID 优先取最近的 `[data-cascade-id]`，其次取 React fiber 上的 `conversationId`，最后取路由 `/c/<uuid>`。
- 圆环插入输入框底部工具栏：以 `[data-testid="model-selector-trigger"]` 为锚点找横向 footer 行，插到右侧按钮组之前；找不到锚点时本轮不挂载，避免破坏输入框布局。

### 6.3 视觉规则

- 16px 显示尺寸的 SVG 圆环（18 viewBox），2px 描边，圆环旁显示整数百分比。
- 颜色分层：`< 80%` 正常，`80%–94%` 警告，`>= 95%` 临界。
- 悬停弹出上下文窗口：已用/上限、分类占比、缓存复用、本步新增、剩余空间与压缩次数。
- 无数据时不显示圆环，不显示占位文案。
- 圆环本身不参与翻译，`aria-label` 同步为中文。

### 6.4 失败降级

- 会话库不存在、打不开、没有 `gen_metadata`、解析失败：本轮跳过，不覆盖上一次有效值。
- 同一会话的库签名（mtime / size / WAL）未变时复用缓存，避免每 2.5 秒重解析。
- 页面取不到 cascadeId 且不在首页时：daemon 取最近 10 分钟内修改的会话库作为兜底；首页不显示圆环，避免拿旧会话数据冒充当前会话。

### 6.5 功能三：插件设置页

- 挂载点沿用参考工程：`[data-testid="settings-sidebar"]` + 设置弹窗右侧内容区。
- 导航与面板使用 `agy-settings-*` 命名，避免与参考插件同时安装时冲突。
- 页面内容：
  - 功能开关：中文界面、上下文用量圆环、自动重拉 CDP。
  - 上下文：自动读取 / 手动上限、兜底上限。
  - 应用通道：自动 / 稳定版 / Insiders。
  - 关于：版本、配置文件路径、会话库读取状态。
- 保存链路：
  - 页面调用 CDP binding `__agyUpdateSettings`。
  - daemon 用 `sanitizeConfigPatch` 校验，原子写 `user/config.json`，重建注入包并重新注入。
  - 页面通过 `__agy_on_settings_state` 接收结果；重注入后保留当前设置页签状态。
- 关闭汉化后，设置页自动切换英文文案。

### 6.6 模型速率

- 数据复用 `gen_metadata`：`tps = outTok / stream`，超过 3000 时回退到 `outTok / totDur`。
- 输入框圆环左侧显示 `xx tok/s`；无速率数据时只显示圆环。
- 悬停显示端到端速率、首字耗时（TTFT）、输出 token 和模型名。

### 6.7 字体设置

- daemon 扫描本机 `.ttf/.otf/.ttc/.otc` 的 SFNT `name` 表，按 sans / mono 分组，缓存 60 秒。
- 设置页提供“全局 / 分区”模式；分区可分别选择界面、对话、代码字体。
- 运行时把选择写入 `--font-sans / --font-mono / --ag-chat-font` 和对应选择器；关闭选择时移除注入样式。
- 字体名在 daemon 侧过滤 `url()`、`expression()`、`@import` 等危险内容。

### 6.8 版本与更新

- 更新源是 `user/config.json` 的 `updateRepo`，格式 `owner/repo`，默认留空。
- 检查更新读取远端 `core/manifest.json`，并与 GitHub Release 版本、本地 manifest 做 semver / SHA-256 差异比较。
- 应用更新逐文件下载并校验 SHA-256，备份到 `backups/` 与 `core.prev/`，只替换 `core/` 和顶层安装文件，保留 `user/`。
- 更新完成后调用 `install.mjs install` 重启后台服务；设置页提供“重新载入”用于本地热重载。

### 6.9 对话节点导航

- 参考工程没有实现该交互，只把原生 `[data-testid="conversation-navigator-turn"]` 排除出翻译范围；本功能按截图复刻。
- 从 `[data-testid="conversation-view"]` 中提取用户消息与后续回答，按 DOM 顺序生成轮次。
- 每轮渲染一根短条；悬停显示用户提问、回答摘要和首条要点，点击滚动到该轮。
- 当前视口对应的短条加粗；启用插件导航时隐藏原生轮次条，关闭模块后恢复。
- 限制：只覆盖当前已渲染的轮次；如果 Antigravity 对历史消息做虚拟滚动，旧轮次可能不在导航中。

## 7. 实施顺序

1. 写 `docs/`，固定范围和接口。
2. 补工程骨架：`install.mjs`、`scripts/check.mjs`、`package.json`、`README.md`。
3. 迁移中文界面：词典、引擎、CSS 注入、版本哈希。
4. 迁移上下文数据链路：protobuf、会话库读取、daemon 推送。
5. 实现圆环 UI：定位、SVG、悬停提示、重挂载。
6. 实现设置页：原生 Settings 挂载、配置读写、热重载。
7. 补模型速率、字体扫描与设置、更新检查与应用。
8. 补测试、生成 manifest、跑全量校验。

## 8. 验证计划

可自动验证：

- `npm run check`：所有 `.mjs` 语法检查 + 运行时拼包语法检查。
- `npm test`：上下文计算（临时 sqlite 库）、圆环纯函数与挂载、词典覆盖、manifest 一致性。
- `npm test` 还覆盖：设置页挂载、开关/通道写入、配置清洗。
- `npm test` 还覆盖：字体配置清洗、更新 semver / manifest diff / SHA-256 校验。
- `npm run manifest`：生成 `core/manifest.json`。
- `node install.mjs doctor`：环境、完整性、CDP 状态（只读）。

需要人工/真机验证：

- 打开 Antigravity 工作台，确认中文文案与输入框圆环出现。
- 切换会话、分屏、重启应用后圆环是否跟随正确会话。
- 悬停提示的百分比是否与会话库计算值一致。
- Settings → `agy-plugin` 是否能打开、修改后是否热重载。
- 字体下拉是否能列出本机字体并即时生效。
- 配置更新源后是否能检查更新；应用更新前会覆盖 `core/`，只在确认后操作。

## 9. 风险

- 选择器依赖 Antigravity 2.35.2 的 DOM；版本升级可能失效。圆环定位和 cascadeId 提取都做了多级兜底。
- `gen_metadata` 是未公开的 protobuf 结构；字段变化会导致占比错误或隐藏。解析失败时宁可不显示，不猜测。
- `node:sqlite` 在 Node 22 仍标记实验特性；需要 Node >= 22.13（本机 24.14.1）。
- i18n 词典来自参考工程，包含尚未迁移功能的词条；首版允许冗余，后续按真实界面裁剪。
- 多窗口 / 分屏下按输入框各挂一个圆环，同一页面按活动会话批量推送；分屏极端场景可能滞后一个同步周期。
- 设置页依赖 Antigravity 原生 Settings 的侧栏/右侧面板结构；结构变化时页面可能不挂载，但不会影响注入本身。
- 更新功能依赖 GitHub 网络与仓库结构；默认未配置更新源，不会主动联网。
- 自更新会替换已安装 `core/`，因此每次应用前都会备份并逐文件校验 SHA-256。
