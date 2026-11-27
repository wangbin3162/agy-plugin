# 后续扩展路线

> 对照工程：`../temp/antigravity-codex-theme` 1.4.2
> 当前已完成：中文界面、上下文用量圆环、概览上下文面板（一期）、模型速率、插件设置页、字体设置、版本与更新、对话节点导航、思考强度滑块。

## 结论

- 参考工程还有 **8 组** 功能可以按现有架构平移。
- 另有 **1 组** 需要新做：圆环样式与阈值配置。
- 思考强度滑块已完整引入 MIT 上游 `LLYSH-HANNARI/antigravity-Codex-Claude-effort-slider`：读取原生模型选择器 React 状态，拖动时调用宿主模型 setter。

## 已移植

| 扩展 | 状态 | 说明 |
| --- | --- | --- |
| 中文界面 | 已移植 | 2030 条词典、WeakMap 原地替换、MutationObserver 增量扫描、原生右键菜单补丁 |
| 上下文用量圆环 | 已移植 | 只读会话库，输入框工具栏圆环 + 悬停百分比 |
| 概览上下文面板 | 已实现（一期） | 右侧概览显示已用/上限、分类占比、缓存复用、新增输入、剩余空间和压缩次数；不含子智能体列表 |
| 模型速率 | 已移植（基础版） | 输入框 `tok/s`，悬停显示端到端、TTFT、输出 token |
| 插件设置页 | 已移植 | Antigravity 原生 Settings 内嵌页，热写 `user/config.json` |
| 字体设置 | 已移植 | 本机 SFNT 扫描，全局/分区 UI、对话、代码字体 |
| 版本与更新 | 已移植 | GitHub 更新源、SHA-256 校验、备份、后台重启和手动热重载 |
| 对话节点导航 | 已实现（自定义） | 左侧轮次短条、悬停预览、点击跳转；参考工程未实现 |
| 思考强度滑块 | 已实现（完整引入 MIT 上游） | 模型菜单底部的双风格滑条；连续物理拖动、档位记忆、Orchestrator、右键设置；固定档位模型只读 |

## 可原样移植的 8 组

| # | 扩展 | 参考来源 | 前置条件 | 工作量 | 风险 |
| --- | --- | --- | --- | --- | --- |
| 1 | 每轮对话 token 统计 | `50-telemetry-ui.js`、`telemetry-renderer.mjs` | 已有会话库读取 | 中 | 中：轮次切分依赖 `steps` 表 |
| 2 | 4 态会话状态灯 | `30-antigravity-probe.js`、`40-status-machine.js` | CDP 实时探测 | 中 | 中：状态判定规则多 |
| 3 | 模型额度面板 | `55-quota-ui.js`、`35-quota.css` | 额度数据源（原生用量同步/接口） | 中高 | 中高：额度接口未公开 |
| 4 | 昼夜主题 | `20-theme-sync.js`、`00/10/20-*.css` | 无 | 中 | 中：容易与 Antigravity 自身主题冲突 |
| 5 | 输入框下一句预测 | `70-prompt-suggestions.js`、`prompt-suggest.mjs` | 本机 `agy` CLI、模型列表 | 高 | 高：额外进程、模型调用与隐私 |
| 6 | 死锁修复 + 缩放快捷键 | `10-guards.js` | 无 | 低 | 低：小范围事件补丁 |
| 7 | SSH 远程只读统计 | `ssh-remote.mjs`、`metrics_reader.py` | 远端 Python 3、免密 SSH | 高 | 高：安全边界与运维要求 |
| 8 | 自定义 CSS / JS | `paths.mjs` 的 `customCss/customJs` | 无 | 低 | 中：用户脚本可执行任意页面代码 |

## 仍需新做的 1 组

| # | 扩展 | 为什么不能直接平移 | 可行路径 |
| --- | --- | --- | --- |
| 10 | 圆环样式 / 阈值配置 | 参考工程的环形样式属于模型额度，不是上下文圆环 | 在设置页增加阈值与样式选项，复用 `65-context-ring.js` 的 SVG 渲染 |

## 建议顺序

1. **每轮 token 统计**：概览上下文分类一期已完成；继续补逐轮 token 与费用。
2. **4 态状态灯**：补实时探测，但状态机规则要按 Antigravity 版本收敛。
3. **昼夜主题**：纯前端，适合快速扩展视觉。
4. **模型额度**：先确认额度数据源，再决定是否移植 6 种样式。
5. **死锁修复 / 缩放快捷键 / 自定义 CSS-JS**：小补丁，可随时插入。
6. **输入预测**：收益大但成本和风险都高，放在数据面板稳定之后。
7. **SSH 远程**：涉及远端权限与数据边界，最后做。

## 设置页扩展方式

新增一个扩展时，只需要三处：

1. `core/installer/features.mjs` 增加运行时/样式文件。
2. `core/daemon/paths.mjs` 的 `sanitizeConfigPatch` 增加可编辑配置项，并在 boot payload 暴露。
3. `core/runtime/75-settings-ui.js` 增加一个开关或分段控件；保存仍走 `__agyUpdateSettings`，daemon 会写 `user/config.json` 并热重载。

## 关于“思考强度”

- 原参考工程的 `Thinking effort` 只服务输入预测，不控制主对话。
- 当前实现完整引入 MIT 项目 `LLYSH-HANNARI/antigravity-Codex-Claude-effort-slider` v1.5.1，许可证见 `core/THIRD_PARTY_NOTICES.md`。
- 档位从模型选择器的 `effortIndex` / `modelOptions` 读取；提交优先走 `setModelConfigByLabelForConversation`，新版回退到 `setSelectedModel`。
- 菜单结构或 React 状态变化时，滑块会退化为只读或不显示，不会猜测档位。
