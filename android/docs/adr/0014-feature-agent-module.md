# ADR-0014：Agent Loop 独立为 `:feature:agent` 模块，并通过 `:app` slot 接入 Home

- 状态：Accepted
- 日期：2026-12-23
- 负责人：architecture
- 修订：ADR-0013 第 2、3、4 条中关于 Agent Loop 与 Provider 配置归属的部分

## 背景

ADR-0013 把基础 Agent Loop 放在 `:data` 的 `AgentRepositoryImpl`，`HomeViewModel` 同时管理
聊天消息、设置与更新。用户要求把 Agent Loop 做成 `android/feature/` 下的独立功能模块，
且工程已采用 V3.2 架构门禁：Feature 之间不得互相依赖，不能由 Feature 依赖 `:data`，
跨 Feature UI 只能通过 `:app` 注入公开 slot。

## 决策

1. **新增独立模块 `:feature:agent`**
   - 位于 `android/feature/agent`，依赖白名单与 `:feature:home` 一致：
     `:domain`、`:core:common`、`:core:designsystem`、`:core:ui`、`:core:logger`；
   - 模块内包含：`AgentLoop`（基础多轮请求、空回复追问重试、reasoning 回退）、
     `AgentViewModel` / `AgentUiState` / `AgentMutation` / `AgentReducer`、
     `AgentScreenContent`（聊天 + NSH 动态卡片）、`chat/AgentModels` 与 `AgentMapper`、
     `AgentUiMapper`、私有纯 Kotlin `domain/AgentModels.kt`（`AgentMessage` / `AgentRole`）；
   - 对外只公开 `AgentNavigation.kt` 中的 `AgentSlot(modifier)`（ARCH-014）。

2. **`:feature:home` 回到宿主角色的边界**
   - 移除聊天 UI、聊天消息、发送事件与 `AgentRepository` 依赖；
   - 保留设置页、供应商设置编辑（`SaveProviderSettingsUseCase`）、更新与底部悬浮导航；
   - `homeGraph` 增加 `agentSlot: @Composable (Modifier) -> Unit` 公开参数，
     `HomeScreenContent(state, agentSlot, callbacks)` 仅渲染注入的 slot，不引用 `:feature:agent`。

3. **`:app` 负责装配**
   - `AppNavigation` 调用 `homeGraph(agentSlot = { modifier -> AgentSlot(modifier) })`，
     同时依赖 `:feature:home` 与 `:feature:agent`，Feature 之间零依赖；
   - `:docs-test` 同步依赖两个 Feature，公开参考代码编译 `homeGraph(agentSlot)` 与 `AgentSlot`。

4. **Agent Loop 与供应商配置解耦**
   - Domain 删除 `AgentRepository`、`AgentMessage`、`AgentRole` 契约（改为 `:feature:agent` 内部类型）；
   - 保留 Domain `ProviderConfig` / `ProviderSettingsRepository` 作为跨 Feature 共享状态契约，
     `:feature:agent` 通过 `ProviderSettingsRepository.config` 读取当前供应商配置，
     通过 `UiPreferencesRepository.appTheme` 跟随主题；
   - `AgentLoop` 使用 OkHttp + kotlinx.serialization 直接实现 OpenAI 兼容协议，由 `@IoDispatcher` 切线程；
     这是对“核心网络设施位于 Core/Data”原则的已记录偏离：网络调用仅存在于 `:feature:agent` 内的
     `AgentLoop`，不新增 Feature→Data/Core:network 依赖，模块边界仍可由 `modules.yaml` 校验；
     若未来需要多模块复用/统一代理，应把传输下沉为 Domain 契约 + Data 实现。

5. **`:data` 与架构追踪同步**
   - 删除 `AgentRepositoryImpl`、`AgentRepositoryImplTest` 与 `RepositoryModule.bindAgentRepository`；
   - `modules.yaml` 登记 `:feature:agent`，更新 `:app` / `:docs-test` 依赖；
   - `core-paths.yaml` 新增 `CP-AGENT-001`，`prCheck` 增加 `:feature:agent` 单元测试与 Lint；
   - 重新生成 `architecture/dependencies.snapshot` 与 `architecture/public-api.snapshot`
     （公开 API 变化：`homeGraph` 签名 + `AgentSlot`，移除 Domain Agent 接口）；
   - `ARCH-013` 校验强化为完整 import 白名单，保证 Feature 私有 `domain` 包仅含纯 Kotlin/Domain 依赖。

## 备选方案

- 让 `:feature:home` 直接依赖 `:feature:agent`：违反 ARCH-002（Feature 之间零依赖），被架构校验阻断。
- 继续把 Agent Loop 留在 `:data`：不符合用户要求把 Agent Loop 作为独立 Feature 模块。
- 在 `:app` 手写 Repository 绑定：违反组合根不手写跨模块绑定原则；直接由 `AgentViewModel` 注入
  模块内 `AgentLoop` 更简单。

## 影响范围

- 新增 `:feature:agent`；修改 `:feature:home`、`:app`、`:domain`、`:data`、`:docs-test`、`build.gradle.kts`、`settings.gradle.kts`；
- 依赖图新增模块与 2 条 app/docs-test → feature:agent 边，Feature 依赖白名单保持不变；
- 运行行为不变：聊天主界面、供应商设置、NSH 动态卡片与主题同步保持原样。

## 关联规范条款

四.2 / 四.3 / 八（UI 嵌入由 `:app` 注入 slot）/ 十一 / 十三.1 / 十四.1~十四.6 / ARCH-002 / ARCH-008 / ARCH-013 / ARCH-014 / ARCH-017 / ARCH-026 / REV-013 / REV-018

## 测试与迁移

- `AgentLoopTest`（MockWebServer）与 `AgentViewModelTest` 迁入 `:feature:agent`；
- `HomeViewModelTest` 仅保留设置/更新/供应商保存；`HomeReducerTest` 移除聊天状态；
- 验证：`:feature:agent` / `:feature:home` / `:data` / `:domain` / `:app` / `:docs-test` 测试通过，
  `architectureCheck`、`publicApiCheck`、`prCheck` 全部通过，`:app:assembleDebug` 成功。

## 复审条件

当 Agent Loop 需要被第二个 Feature 复用、增加工具调用/多供应商抽象、或需要统一网络代理/观测时，
重新评审是否将传输与 Loop 契约上移至 Domain/Data。
