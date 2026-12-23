# 茉莉（Jasmine Agent）· Android 多模块工程

严格对应 `Android_现代化应用架构设计规范_修订版V3.md`（V3.2）的 Android 工程。
应用名称「茉莉」，包名 `com.lhzkml.jasmineagent`；主界面为聊天，由基础 Agent Loop 驱动，
设置内提供「供应商设置」（API Key、baseUrl、模型、system prompt）。

## 技术基线（已锁定）

| 项目 | 版本 |
|---|---|
| AGP | 9.5.3 |
| Gradle | 9.9.3（Wrapper 内置 SHA-256 校验） |
| Kotlin / KSP | 2.4.21 / 2.3.13 |
| compileSdk / targetSdk / minSdk | 37（minor 2） / 37 / 26 |
| JVM target | 17 |
| Compose BOM | 2026.11.01 |
| Hilt | 2.60.1 |
| Room / WorkManager / DataStore | 2.8.5 / 2.12.0 / 1.3.0 |
| Robolectric（仅测试） | 4.18.1（JVM 上运行 Compose 断言，`@Config(sdk = [36])`） |

## 模块

```
:app                 组合根、AppViewModel、AppNavigation、启动动画与唯一 @ApplicationScope
:feature:home        宿主页面：设置页、供应商设置编辑、更新、底部悬浮导航（不依赖 Agent）
:feature:agent       独立 Agent Loop 功能模块：AgentLoop 网络调用/重试、AgentViewModel、输入框（Compose）与 NSH 聊天区域
:domain              纯 Kotlin：ProviderConfig、Repository 接口、更新/会话契约
:data                Repository 实现、DataStore、Room、outbox、Worker、错误映射
:core:common         AppResult / AppError / safeCall / asAppResult / 重订阅策略 / 限定符
:core:network        OkHttp、令牌刷新 single-flight、网络监测
:core:database       Room 构建辅助
:core:datastore      DataStore 构建辅助
:core:designsystem   主题、悬浮导航与基础组件
:core:ui             UiText、PendingEffect 队列、HandlePendingEffects
:core:logger         脱敏日志
:core:workmanager    WorkManager / HiltWorkerFactory 装配
:core:testing        MainDispatcherRule
:docs-test           公开契约参考代码编译（ARCH-033）
```

依赖方向由 `architectureCheck` 校验，任何越界都会以 ARCH ID 失败。

## 常用命令

```bash
./gradlew :app:assembleDebug          # 构建 Debug APK（测试签名）
./gradlew :app:assembleRelease        # 构建 Release APK（无正式材料时回退测试签名）
./gradlew test testDebugUnitTest      # 全部 JVM 单元 / 集成 / UI 断言测试
./gradlew architectureCheck           # ARCH-001..033 + Detekt + 公开示例编译
./gradlew publicApiCheck              # REV-014 公开 API 兼容快照
./gradlew prCheck                     # PR 门禁
./gradlew nightlyCheck                # Nightly 主机侧门禁
./gradlew releaseCheck                # Release 门禁（含公开 API 与示例编译）
./gradlew connectedDebugAndroidTest   # 设备测试（需模拟器/真机）
```

## 业务与架构要点

- **Agent Loop（独立 Feature）**：`feature/agent/.../AgentLoop.kt` 以 SSE（`stream=true`）调 `<baseUrl>/chat/completions`，把 system prompt + 多轮历史发给模型；
  空回复追加「请给出回答。」重试最多 3 轮；通过 `@IoDispatcher` 切 IO 线程。`AgentViewModel`、`AgentScreenContent`、
  `AgentUiState` 与聊天模型都在 `:feature:agent`，对外只公开 `AgentSlot(modifier)`。
- **混合流式协议（本地）**：模型同一条回复可自由混合 Markdown、` ```json ` 与 ` ```nsh `（TSX/JSX）动态界面，
  无远程渲染服务。`MixedContentParser` 把流式文本切为分段；`AssistantContentProcessor` 生成稳定 block id 并调用
  本地 `TsxUiCompiler` 把 TSX/JS 编译成完整 NSH `bundle.js`（根节点经 `__wrapRoot` 上报尺寸）；`NshUiRuntime`
  用 `nsh:rt` 低层原语提供 Card/Text/View/Row/Column/Stack/Badge/Divider/Spacer/Progress/Checkbox/Chart/Input/Button/Image
  及语义色主题。流式期间允许未闭合标签自动补全并保留上一次成功编译结果，完成后严格校验；JSON 块流式占位、
  完成后格式化并校验。
- **NSH 聊天区域与嵌套沙箱**：整个聊天区域（消息列表、用户气泡、纯文本 Markdown、JSON/代码块与动态界面占位）由
  `nsh-dynamic/App.tsx` 构建进 `app/src/main/assets/nsh/`，经单个 `NshView` 渲染；底部输入框、发送按钮与主题仍由
  Jetpack Compose 负责。Compose 通过 `NshView.setParams(payload)` 传入初始状态、`send("chat", payload)` 下发完整
  聊天快照。每个 ` ```nsh ` 分段由宿主原生组件 `IntelligentUiComponent` 创建独立嵌套 `NshView`（独立 QuickJS-ng VM），
  仅授予 `ui.action` / `ui.size` host 能力并限制资源；`ui.action` 回传 `AgentViewModel` 生成系统提示消息。
  NSH 产物更新：`cd nsh-dynamic && nsh check && nsh test && nsh build`，再把 `.nsh/out` 下的
  `app.json`、`bundle.js`、`bundle.js.map`、`bundle.nshc`、`capabilities.json` 复制到 `android/app/src/main/assets/nsh/`。
- **供应商设置**：`ProviderSettingsRepositoryImpl` 以 DataStore 为 SSOT，读取失败降级默认配置并记日志；
  `SaveProviderSettingsUseCase` 是 Feature 私有纯 Kotlin 规则；设置页入口在「其他 → 供应商设置」。
- **UDF**：`HomeViewModel` 管理设置/更新状态；`AgentViewModel` 管理 `AgentUiState`，各自经 `writeState` / `dispatch` 原子更新；
  错误以 `AppError` 存入 `ChatMessage.error`，由 Agent 的 `toAgentUiText()` 转文案，不在 ViewModel 拼提示。
- **Feature 边界**：`:feature:home` 只公开 `HomeRoute` / `homeGraph` / `HomeDeepLinks`，`:feature:agent` 只公开 `AgentSlot`；
  两者零依赖，`:app` 在 `homeGraph(agentSlot = { AgentSlot(it) })` 注入；Home 的 UI 拆为 `HomeScreen` 与无状态 `HomeScreenContent(state, agentSlot, callbacks)`。
- **全局状态**：主题/语言/导航样式/供应商配置由 Data 单例经 Domain 接口暴露，App/Feature ViewModel 各自映射 UiState。
- **深链**：统一 `jasmine://app` 入口，`HomeDeepLinks` 校验路径与参数，`AppViewModel` 用 `SavedStateHandle` 暂存。

## 架构校验与评审

- `build-logic/architecture/modules.yaml`：模块与允许依赖（含测试变体）。
- `build-logic/architecture/rules.yaml`：ARCH/REV 追踪（架构校验会检查全部 ID 为 active）。
- `build-logic/architecture/core-paths.yaml`：核心路径、所属模块、测试任务与门禁层级（校验模块/任务真实存在）。
- `architecture/dependencies.snapshot`：主源集依赖快照（LF 行尾）。
- `architecture/public-api.snapshot`：公开签名快照（`updatePublicApiSnapshot` 更新，需 ADR）。
- `.github/pull_request_template.md`：REV-001～020 逐项留痕。
- `config/detekt/detekt.yml`：Detekt 规则。
- `.github/workflows/ci.yml`：PR / Nightly（定时+模拟器）/ Release（tag）三层门禁。
- ADR 位于 `docs/adr/`；关键决策见 `0013-jasmine-agent-loop.md`（取代 `0012-rapfi-engine.md`）、`0014-feature-agent-module.md`（Agent Loop 独立为 `:feature:agent`）、`0015-nsh-chat-area.md`（聊天区域整体迁移到 NSH，输入框保留 Compose）与 `0016-mixed-ui-streaming-protocol.md`（本地 Markdown + JSON + TSX 混合流式协议、TSX 编译器、嵌套 QuickJS 沙箱与动态组件运行时）。

## 测试分布

| 层级 | 位置 | 任务 | 门禁 |
|---|---|---|---|
| 领域、重订阅、错误模型 | `:domain`、`:core:common` | `test` | PR |
| Reducer / ViewModel / Effect 队列 | 各 Feature、`:core:ui` | `testDebugUnitTest` | PR |
| Compose UI 断言与 Effect 生命周期 | 各 Feature、`:core:ui`（Robolectric） | `testDebugUnitTest` | PR |
| Repository / DataStore / Agent Loop / Worker | `:data`（Robolectric/MockWebServer） | `testDebugUnitTest` | PR |
| 根导航、深链、恢复 | `:app` | `testDebugUnitTest` / `connectedDebugAndroidTest` | PR / Nightly |

## 已知边界

- Compose UI 断言与 Data 集成测试通过 Robolectric 在 JVM 上执行，`prCheck` 即可覆盖，不依赖设备。
- 本工程未覆盖安全、性能、无障碍、国际化与发布流程，这些需要独立规范补充。
