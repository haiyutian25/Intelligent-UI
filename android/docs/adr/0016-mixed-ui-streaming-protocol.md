# ADR-0016：本地 Markdown + 动态 UI 混合流式协议

- 状态：Accepted
- 日期：2026-12-23
- 负责人：agent
- 修订：ADR-0015 中“动态回复卡片按固定 spec 渲染、经 host chat.action 回传”的描述

## 背景

用户要求完全本地（不引入远程服务端）实现类似 OpenAI《How we built Intelligent UI》的混合流式协议：
模型在同一条回复中自动混合输出 Markdown、JSON 与 TSX/JSX 动态界面，不预先固定块位置；本地完成流式解析、
TSX → JS 编译与状态协调，并交由 `libnsh.so` 内置的 QuickJS-ng 与 Rust 原生渲染层执行。

NSH 的生产运行时禁用 `new Function`，不能在外层聊天 JS 的 QuickJS VM 中动态执行模型代码；因此动态界面必须
由宿主创建独立的嵌套 `NshView`，每个界面拥有自己的 QuickJS VM。

## 决策

1. **混合流式解析（`:feature:agent`）**
   - `MixedContentParser` 将模型原始输出解析为有序分段：普通文本（Markdown）、` ```json `、` ```nsh `（也接受
     `tsx` / `jsx`，支持 `~~~` 围栏）以及其它语言代码块；未闭合围栏在流式中间态保留为 `complete=false`；
   - `ChatMessage` 不再持有固定 `ChatSpec`，改为 `segments: List<ChatSegment>`（`Markdown`、`Json`、`Code`、`Nsh`）；
   - `AssistantContentProcessor` 按消息与分段序号生成稳定 block id，避免流式重排时重建 VM；流式阶段 TSX
     暂不可解析时保留上一次成功编译的 `js`，回复完成后再严格校验并显示错误；
   - SSE 每到达一个 delta 就对累计文本重新解析与编译，失败只影响当前分段。

2. **本地流式 TSX → NSH bundle 编译器**
   - `TsxUiCompiler` 实现顶层语句拆分、JSX 标签/属性/表达式/Fragment 解析、JSX 到 `__ui(tag, props, ...children)`
     转换，支持 `{...}` 属性展开、事件属性保持函数、非事件表达式自动包成响应式 accessor；
   - 流式中间态允许未闭合标签自动补全，完成后（`allowAutoClose=false`）严格拒绝未闭合标签；
   - 拒绝 `import`/`export`；输入限定为一个 JSX 片段，或若干 JS 声明/函数后跟最终 JSX 表达式/`return JSX`；
   - 生成完整 `bundle.js`：`nsh:rt` 前导 + 内嵌组件运行时 + `mount(() => __wrapRoot(root))`。根节点经 `__wrapRoot`
     包裹，内层 `onLayout` 读取内容尺寸并通过 `host.call("ui.size", ...)` 上报宿主。

3. **内嵌组件运行时（`NshUiRuntime`）**
   - 只使用 `nsh:rt` 低层原语（`element`、`prop`、`bindProp`、`append`、`insert`、`cond`、`text`、`component`），
     保证动态样式、动态子节点与主题切换保持 NSH 细粒度响应式更新；
   - 内置组件：`Card`、`Text`、`View`、`Row`、`Column`、`Stack`、`Fragment`、`Badge`、`Divider`、`Spacer`、
     `Progress`、`Checkbox`、`Chart`（bar / line / pie / donut，折线与饼图使用 NSH `Canvas`）、`Input`、`Button`、`Image`；
   - 主题：读取宿主传入的 `dark` 与 `paletteJson`，监听 `host.on("theme")` 切换色板；语义色
     （`background/surface/surfaceVariant/text/muted/border/primary/onPrimary/primaryContainer/error`）在组件属性与
     `style` 对象（`color`/`backgroundColor`/`borderColor`/`placeholderColor`）中统一解析；
   - 交互：`signal/computed/effect` 响应式更新；`Checkbox` 支持受控/非受控；`Input` 支持受控/非受控且
     `onChange` 兼容 `e.value` 事件对象与直接字符串两种模型写法；`Button` 支持 `onPress` 与 `action`/`payload`
     经 `host.call("ui.action", ...)` 上报宿主。

4. **嵌套沙箱宿主（`IntelligentUiComponent`）**
   - 外层聊天区域 `NshView` 注册原生组件 `intelligent-ui`，每个 ` ```nsh ` 分段对应一个嵌套 `NshView`
     （独立 QuickJS-ng VM）；
   - 嵌套 VM 仅授予 `host: ["ui.action", "ui.size"]`，网络/进程/文件/剪贴板等能力全部为空，并限制内存、调用
     次数与堆大小；
   - 宿主把生成的 `bundle.js` 与受限 `capabilities.json` 写入应用缓存目录后通过 `loadBundleFile` 加载，
     流式阶段去抖（80ms）并在 `complete` 时立即加载；每块状态独立，不共享全局变量；
   - 宿主通过 `NshComponentContext.setSize` 按内容高度扩展组件区域，尺寸更新切回主线程执行；`ui.action` 回传
     `AgentViewModel` 生成系统提示消息（不直接发送给模型）。

5. **外层 NSH 聊天区域（`nsh-dynamic/App.tsx`）**
   - 仍由单个 `NshView` 渲染整个聊天列表；新增 Markdown 渲染（标题、段落、强调、行内代码、链接、引用、列表、表格、
     分隔线、围栏代码块）、`JsonBlock`（流式解析中/格式化/错误）与 `NshBlock`（编译中/编译失败/嵌套宿主）；
   - 模型回答保持无气泡纯文本；NSH 动态卡片本身由嵌套宿主渲染；
   - 外层能力收窄为 `{"host":[]}`，动态界面的 host 能力全部在嵌套 VM 内单独授权；
   - `HomeScreenContent` 在设置页打开时不再卸载聊天区域，而是把不透明设置页覆盖其上（并清理输入焦点与键盘），
     返回聊天后外层 `NshView` 与各动态界面的 QuickJS VM 仍保留，信号状态、勾选与输入内容不会重置。

6. **提示词与协议约定**
   - `ProviderConfig.DEFAULT_SYSTEM_PROMPT` 更新为混合输出协议说明（Markdown/JSON/```nsh、可用组件、语义色、
     signal 状态、事件与受控组件写法）；旧的默认提示词（`LEGACY_DEFAULT_SYSTEM_PROMPT`）在读取时自动迁移。

7. **测试与文档**
   - 新增 `MixedContentParserTest`、`TsxUiCompilerTest`，重写 `AgentNshPayloadTest`、`AgentViewModelTest`；
   - `nsh-dynamic/App.test.tsx` 覆盖混合 Markdown+JSON+动态界面占位/错误；
   - 生成的 bundle 经 Node 语法检查并在真机验证卡片、进度、复选框、柱状图、输入框、按钮动作与尺寸上报。

## 备选方案

- 使用远程渲染服务：用户明确要求完全本地，未采纳。
- 在外层 NSH JS 中 `eval` 模型代码：生产运行时禁用 `new Function`，且会把动态代码暴露给聊天 UI 上下文，拒绝。
- 继续维护固定 JSON UI spec：无法覆盖模型自由混合 Markdown/JSX 的要求，已删除。
- 把 TSX 编译放到设备端 JS 引擎执行：需要额外打包 Babel/SWC 等大体积依赖且受字符串执行限制，改为 Kotlin 本地编译器。

## 影响范围

- `android/feature/agent/.../chat/`：新增 `MixedContentParser.kt`、`TsxUiCompiler.kt`、`NshUiRuntime.kt`、
  `AssistantContentProcessor.kt`，重写 `AgentModels.kt`；
- `AgentUiState.kt`、`AgentViewModel.kt`、`AgentNavigation.kt`、`AgentNshPayload.kt`、`AgentScreenContent.kt`，
  新增 `IntelligentUiComponent.kt`；
- `domain/ProviderConfig.kt`、`data/ProviderSettingsRepositoryImpl.kt`；
- `nsh-dynamic/App.tsx`、`nsh-dynamic/nsh.json`、`nsh-dynamic/App.test.tsx` 与 `android/app/src/main/assets/nsh/*`；
- `feature/home/.../HomeScreenContent.kt`（设置页覆盖层保留聊天组合）；
- 单元测试与 README / ADR 索引；`AgentSlot` 公开签名不变。

## 关联规范条款

四.2 / 四.3 / 八（UI 嵌入由 `:app` 注入 slot）/ 十一 / 十三.1 / 十四.1~十四.6 / ARCH-002 / ARCH-014 / ARCH-017

## 复审条件

当 NSH 提供受控的字符串代码执行或官方动态组件协议，或需要跨动态界面共享状态/支持多文件模块时，重新评审
编译器、沙箱与运行时边界。
