# ADR-0015：聊天主区域整体迁移至 NSH，底部输入框保留 Jetpack Compose

- 状态：Accepted
- 日期：2026-12-23
- 负责人：agent
- 修订：ADR-0014 中 `AgentScreenContent` 仅将动态卡片交给 NSH 的布局描述

## 背景

ADR-0013/0014 中只有固定高度的动态回复卡片由 `NshView` 渲染，聊天消息列表、用户气泡、流式纯文本回复、
错误提示与“模型正在回复…”仍由 Compose 的 `LazyColumn` 和多个消息 Composable 绘制；每条带卡片的回复还会
创建独立的 `NshView`。用户明确要求：中间的整个聊天区域直接由 NSH 渲染，底部输入框保持 Jetpack Compose 不变。

## 决策

1. **单一 NSH 视图承载整个聊天区域**
   - `AgentScreenContent` 只保留 `Surface` + `Column`、一个 `weight(1f)` 的 `AndroidView(NshView)` 和底部 Compose 输入栏；
   - 删除 Compose 的 `LazyColumn`、`MessageBubble`、`TypingBubble`、`NshDynamicCard` 及逐条消息的嵌套 `NshView`；
   - 顶部 72dp 的悬浮设置按钮留白改由 NSH `List` 的 `contentStyle.paddingTop` 负责。

2. **Compose → NSH 单向状态同步**
   - 新增 `AgentNshPayload.kt`，把 `AgentUiState` 映射为 JSON 兼容的 `messages`、`busy`、`dark`、`palette`
     完整快照：消息含 `id`、`role`（`user`/`assistant`）、`text`、`errorText`、`isSystemNote`、`spec`；
   - `palette` 由当前 Compose `MaterialTheme.colorScheme` 转成 `#RRGGBBAA`，让 NSH 聊天区域与 Compose 输入框、
     宿主页面保持同一套浅色/深色配色；`errorText` 继续由 Feature 私有的 `toAgentUiText()` 解析后传入；
   - `NshView.setParams(payload)` 提供创建时初始状态，`AndroidView.update` 通过 `view.send("chat", payload)` 下发后续快照；
     SSE 每来一个 delta 都会更新 `AgentUiState`，因此流式文本直接反映到 NSH 列表。

3. **NSH 聊天界面（`nsh-dynamic/App.tsx`）**
   - 使用虚拟化 `List` 渲染消息，由 `keyExtractor` 按消息 id 复用行；`maintainVisibleContentPosition`
     在流式输出和内容增长时保持贴底，天然替代原 Compose `LazyColumn` 的自动滚动；
   - 用户消息保持右侧主题色气泡，模型回复保持无气泡纯文本；错误消息使用主题 error 色；
   - 当 `busy` 为真且最后一条不是已有文本的 assistant 消息时追加“模型正在回复…”占位行；
   - 动态回复卡片在 NSH 内直接按 `spec` 渲染，不再嵌套第二个 NSH 引擎；点击按钮仍通过
     `host.call("chat.action")` 回传宿主，卡片处理中状态与提示按消息 id 保存在根级 signal 中，兼容 `List` 行复用；
   - `nsh-dynamic/nsh.json` 能力仍只授予 `host: ["chat.action"]`，不新增网络/文件权限。

4. **Compose 侧输入框不变**
   - 底部 `BasicTextField`、发送按钮、`busy` 禁用态、`WindowInsets.safeDrawing` 与发送逻辑保持原样；
   - `AgentViewModel`、`AgentUiState`、`AgentReducer` 与 `AgentLoop` 的接口/行为不变，无需修改公开契约。

5. **验证与文档**
   - `nsh-dynamic/App.test.tsx` 用 `nsh test` 无头验证初始聊天渲染、`host.send("chat")` 流式更新与卡片回调；
   - 同步产物到 `android/app/src/main/assets/nsh/`，新增 `AgentNshPayloadTest` 验证状态映射与颜色格式；
   - 公开 API 无变化，不需要更新 `public-api.snapshot`。

## 备选方案

- 继续用 Compose `LazyColumn` 并在每条回复内嵌 `NshView`：不符合“整个聊天区域由 NSH 渲染”的要求，且多引擎开销大。
- 将底部输入框也迁到 NSH：用户明确要求保留 Jetpack Compose 输入框，未采纳。
- 用 `Scroll` + `Each` 渲染消息：无法虚拟化长历史，也缺少贴底跟随，改为 `List`。

## 影响范围

- `android/feature/agent/.../AgentScreenContent.kt`、新增 `AgentNshPayload.kt`、`chat/AgentModels.kt` 欢迎卡片文案、
  新增 `AgentNshPayloadTest.kt`；
- `nsh-dynamic/App.tsx`、新增 `nsh-dynamic/App.test.tsx`、`android/app/src/main/assets/nsh/*` 构建产物；
- README 与 ADR 索引；不改变 `:feature:agent` 依赖与公开 API。

## 关联规范条款

四.2 / 四.3 / 八（UI 嵌入由 `:app` 注入 slot）/ 十一 / 十三.1 / 十四.1~十四.6 / ARCH-002 / ARCH-014 / ARCH-017

## 复审条件

当 NSH 需要承担底部输入、键盘联动或聊天区域需要拆成多个独立 NSH 页面时，重新评审 slot 与 host 通道边界。
