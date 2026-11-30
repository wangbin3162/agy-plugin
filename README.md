# agy-plugin

非官方 macOS 本地插件：通过 CDP 给 Google Antigravity 注入中文界面，在输入框工具栏显示上下文圆环与生成速度，在模型选择菜单提供思考强度滑块，在输入框上方显示像素宠物，并在原生 Settings 内提供插件配置页。不修改 Antigravity 安装包。

## 功能

- 中文界面：就地翻译工作台文案、占位符、`title` 与 `aria-label`，支持 `user/i18n.override.json` 精确覆盖。
- 上下文用量：输入框底部工具栏显示 16px 圆环与百分比；悬停弹出上下文窗口明细，包含已用 / 上限、分类占比、缓存复用、本步新增输入、剩余空间和压缩次数。
- 模型速率：圆环旁显示速度表盘与 `tok/s`，高/低速按参考工程着色；悬停查看端到端速率、首字耗时、输出 token 和模型名。
- 设置页：Antigravity Settings → `agy-plugin`，可开关功能、设置上下文上限与兜底值、切换通道。
- 字体设置：扫描本机字体，支持全局或分区设置界面 / 对话 / 代码字体。
- 版本与更新：显示版本、配置 GitHub 更新源，支持检查、SHA-256 校验更新和后台热重载。
- 对话节点导航：对话左侧显示轮次短条，悬停预览提问/回答/要点，点击跳转到对应轮次；启用时隐藏原生轮次条。
- 思考强度滑块：完整引入 MIT 上游实现。模型菜单底部显示星尘/胶囊双风格滑条，支持连续物理拖动、档位记忆、Orchestrator 规划器联动、右键动画与刻度设置；单档位模型只读。
- 文件右键菜单：右键文件、图片或产出物，可在访达中定位所在目录，或复制路径。产出物按当前对话 id 在 `~/.gemini/antigravity/brain/<对话 id>/` 查找真实文件。
- 任务进度卡：对话里出现清单或正在执行时，显示可拖拽任务卡，汇总完成数、当前步骤和耗时。
- 像素宠物：输入框上方固定显示小钳（橙色）与紫团（紫色猫）两只 canvas 像素宠物，采用 16×10 无描边方块造型（方形身体、细腿、竖瞳、尖耳与尾巴）。支持呼吸、眨眼、眼神跟随、拖拽（含重力抛掷、落地压扁与自动回位）、拖到同伴头顶松手叠成二层塔、拖动底座带走整座塔、点击递进互动（开心 / 扭动 / 歪头 / 惊讶 / 生气）、长按抚摸、右键投喂甜甜圈、Alt+左键热咖啡，以及拖拽经过同伴时的让路与撞飞反应；当前固定两只，不提供选择或切换。
- 无数据不显示：会话库缺失、格式变化或解析失败时不猜测、不显示占位。

当前不含主题、模型额度、逐轮统计、输入预测和 SSH；后续可移植项见 `docs/extension-roadmap.md`。

## 环境

- macOS
- Google Antigravity（本机验证版本 2.35.2）
- Node.js >= 22.13.0（需要 `node:sqlite` 与全局 `WebSocket`）

## 安装

```bash
node install.mjs install
```

安装器会：

1. 生成 `core/manifest.json`。
2. 把 `core/`、`user/` 和 `install.mjs` 部署到 `~/.gemini/antigravity/agy-plugin`。
3. 需要时给 `~/.antigravity/argv.json` 补 `remote-debugging-port`。
4. 注册 macOS LaunchAgent `com.agy-plugin` 和 daemon 包装脚本。
5. 执行一次 daemon，把运行时注入当前工作台。

如果 Antigravity 已经在运行但没带 CDP 参数：

```bash
node install.mjs relaunch
```

## 常用命令

```bash
npm run check       # 语法、运行时拼包、词典与样式检查
npm test            # 单元测试
npm run manifest    # 重新生成 core/manifest.json
npm run doctor      # 环境、完整性、CDP 状态（只读）
npm run verify      # 执行一次 daemon 并检查注入结果
npm run uninstall   # 停止服务、移除启动器、还原英文界面
```

开发目录自检用 `node install.mjs doctor --target-dir .`；默认 target 是 `~/.gemini/antigravity/agy-plugin`。

## 配置

优先在 Antigravity 的 Settings → `agy-plugin` 页面里修改；也可以直接编辑 `user/config.json`（安装后为 `~/.gemini/antigravity/agy-plugin/user/config.json`）：

```json
{
  "enabled": true,
  "channel": "auto",
  "modules": {
    "i18n": true,
    "contextUsage": true,
    "navigator": true,
    "effortSlider": true,
    "pixelPets": true,
    "fileMenu": true,
    "taskProgress": true,
    "cdpAutoRelaunch": true
  },
  "contextLimit": 0,
  "fallbackContextLimit": 512000,
  "fonts": { "mode": "global", "global": "", "ui": "", "chat": "", "code": "" },
  "updateRepo": ""
}
```

- `contextLimit`：手动指定上下文上限；`0` 表示使用会话记录里的 `maxCtx`。
- `fallbackContextLimit`：记录里没有 `maxCtx` 时的兜底值。
- `channel`：`auto` / `stable` / `insiders`。
- `fonts.mode`：`global` 或 `split`；`global/ui/chat/code` 为字体族名称。
- `updateRepo`：GitHub 更新源，格式 `owner/repo`；留空时只显示本地版本。
- `effortSlider`：挂载完整思考强度滑块；档位来自 Antigravity 原生模型列表，固定档位模型只读。
- `pixelPets`：在输入框上方挂载两只像素宠物；关闭后立即移除。可直接拖拽抛掷，拖到另一只头顶松手可叠放（拖动底座会带着上层移动），点击升级互动，长按抚摸，右键投喂甜甜圈，`Alt`+左键喂热咖啡。
- `fileMenu`：文件、图片和产出物的访达定位与复制路径。
- `taskProgress`：任务进度卡。关闭后立即移除。
- 修改后 daemon 会在下一轮同步自动重载，无需重启应用。

更新会从 `updateRepo` 的 `main` 分支读取 `core/manifest.json`，逐文件校验 SHA-256 后替换 `core/`，保留 `user/`，并调用更新后的 `install.mjs` 重启后台服务。更新源必须是你自己的仓库，且目录结构与本项目一致；不要在不可信仓库上点击“应用更新”。

词典覆盖写在 `user/i18n.override.json`，键为英文原文，值为中文；以 `_` 开头的键会被忽略。

## 上下文数据来源

只读取本机 Antigravity 会话库：

```
~/.gemini/antigravity/conversations/<cascadeId>.db
  → gen_metadata 最后一条
  → protobuf: ctx = in + cacheWrite + cacheRead
  → breakdown: 消息 / 系统提示 / 工具 / 技能 / 子智能体 / 插件 / 规则 / MCP 等分类
  → limit = maxCtx（或配置覆盖）
  → pct = round(ctx / limit * 100)
```

daemon 只读打开数据库，不写入、不上传。解析逻辑见 `core/daemon/context-metrics.mjs` 与 `core/daemon/protobuf.mjs`。

## 目录

```
core/
  daemon.mjs              daemon 入口
  daemon/cdp-bridge.mjs   CDP 附着、注入、上下文推送
  daemon/context-metrics.mjs
  daemon/fonts.mjs
  daemon/protobuf.mjs
  daemon/updater.mjs
  installer/              环境探测、LaunchAgent、manifest
  runtime/                页面侧运行时
  styles/                 圆环样式
  i18n.json               中文词典
user/                     用户配置与覆盖
docs/migration-plan.md    迁移计划
docs/extension-roadmap.md 后续可移植扩展
tests/                    node:test 单元测试
```

## 限制

- 只实现 macOS 自启；Windows / Linux 未验证。
- 选择器依赖 Antigravity 当前 DOM 与模型选择器 React 状态；版本升级后滑块可能失效或退化为只读。
- `gen_metadata` 是未公开结构，字段变化时圆环会隐藏而不是显示错误数值。
- 分屏 / 多窗口按输入框各挂一个圆环，同一页面按活动会话批量推送；极端场景可能滞后一个同步周期。

## 许可

MIT。参考工程：`antigravity-codex-theme`。思考强度滑块完整引入 MIT 项目 `LLYSH-HANNARI/antigravity-Codex-Claude-effort-slider`（v1.5.1），版权与许可证见 `core/THIRD_PARTY_NOTICES.md`。像素宠物的交互与像素风格参考 `RMvdesi/obsidian-prism`，源码为独立实现，未复制其 GPL 代码。
