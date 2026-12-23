# ADR-0013：移除五子棋引擎、应用更名为茉莉并接入基础 Agent Loop 与供应商设置

- 状态：Accepted（Agent Loop 归属已由 ADR-0014 修订，改为独立 `:feature:agent` 模块）
- 日期：2026-12-23
- 负责人：architecture
- 取代：ADR-0012（Rapfi 原生五子棋引擎）

## 背景

原应用是五子棋对弈（Rapfi JNI 引擎 + Compose 棋盘）。后续已把主界面内容替换为聊天场景，
需要把原五子棋能力彻底移除，改为一个使用 DeepSeek / 兼容 OpenAI Chat Completions 接口的
基础 Agent Loop，并在设置内提供供应商配置（API Key、接口地址、模型、系统提示词）。
同时应用名称改为「茉莉」，包名迁移为 `com.lhzkml.jasmineagent`。

本次变更触及公开 Domain 契约与数据绑定，按规范十六.3 / REV-014 / REV-018 需要 ADR 留档。

## 决策

1. **移除五子棋引擎与模块代码**
   - 删除 `domain` 的 `GomokuEngine` 模型/仓库契约与 `RequestAiMoveUseCase`；
   - 删除 `data` 的 Rapfi 三个 Kotlin 文件、`librapfi.so`、`assets/engine` 权重与配置、
     `android/native/rapfi` 原生源码，以及 `RepositoryModule.bindGomokuEngine`；
   - 从 `HomeUiState` / `HomeMutation` / `HomeReducer` / `HomeViewModel` / `HomeScreenContent`
     移除棋盘、落子、悔棋、AI 走子、胜负判定相关状态与事件，仅保留聊天、设置与更新逻辑；
   - 清理中英文 `board_*` / `setup_*` 文案，底部悬浮导航标签改为「聊天 / Chat」，关于页技术栈移除 Rapfi 与 C++/JNI。

2. **基础 Agent Loop**
   - Domain 新增 `AgentMessage` / `AgentRole`、`AgentRepository.runTurn(config, history)`；
   - Data 新增 `AgentRepositoryImpl`：以 SSE（`stream=true`）调用 `<baseUrl>/chat/completions`，system prompt + 历史消息，
     `stream=false`；若模型没有返回文本则追加空的 assistant 与「请给出回答。」重试，最多 3 轮；
     解析 `choices[0].message.content`，为空时回退 `reasoning_content`；
     配置/HTTP/协议问题映射为 `AppError.Business`，取消异常原样重抛；
   - 网络调用通过注入的 `@IoDispatcher CoroutineDispatcher` 切换线程（ARCH-017），不在 Data 层硬编码 `Dispatchers.IO`。

3. **供应商设置**
   - Domain 新增 `ProviderConfig`（默认 `https://api.deepseek.com`、`deepseek-flash`、
     默认中文 system prompt）与 `ProviderSettingsRepository`；
   - Data 新增 `ProviderSettingsRepositoryImpl`，以 DataStore 为 SSOT，读取失败降级为默认配置并记日志，
     保存时裁剪空白、空地址/模型回落默认值；
   - Feature 私有纯 Kotlin UseCase `SaveProviderSettingsUseCase` 承载配置归一化规则；
     `provider/home` 的 `ChatMapper` 负责 UI 消息到 `AgentMessage` 历史的映射；
     `HomeViewModel` 只做事件协调与 `ChatMessageAdded` / `ChatBusyChanged` / `ProviderConfigLoaded` 状态映射；
   - 设置页「其他」分组新增「供应商设置」子页，展示未配置/已配置模型，提供掩码 API Key 与保存按钮。

4. **应用标识与公开 API**
   - `app` 的 `applicationId`、`namespace`、`testInstrumentationRunner` 改为 `com.lhzkml.jasmineagent`，
     Kotlin 源码包同步迁移；应用名与关于页名称改为「茉莉 / Jasmine」；
   - 新增公开 Domain/Core 类型（`ProviderConfig`、`AgentMessage`、`AgentRole`、`AgentRepository`、
     `ProviderSettingsRepository` 等），移除 `GomokuEngine` / `RequestAiMoveUseCase`；
     按 REV-014 重新生成 `architecture/public-api.snapshot`。

5. **架构门禁补齐**
   - `architectureCheck` 增加对 `rules.yaml`（ARCH-001..033 与 REV-001..020 全部 active）、
     `core-paths.yaml`（模块与测试任务必须存在、门禁取值合法）及 `modules.yaml` 主依赖与真实图一致性的校验；
   - 重要流程登记到 `core-paths.yaml`：Agent Loop/供应商/聊天 (`:feature:home:testDebugUnitTest`)、
     供应商持久化 (`:data:testDebugUnitTest`)、通用错误与重订阅 (`:core:common:test`)、
     Effect 队列 (`:core:ui:testDebugUnitTest`)、深链恢复 (`:app:testDebugUnitTest`) 等；
   - `prCheck` 纳入全部相关单元任务，公开示例 `:docs-test` 继续编译公开契约。

## 备选方案

- 保留五子棋作为可选入口：会增加模块复杂度与新界面耦合，且用户明确要求清理引擎相关模块。
- 把 Agent Loop 放在 `:core:network`：会违反 Core 不承载业务语义的边界，故仍放在 `:data` 实现 Domain 接口。
- 在 ViewModel 中直接归一化配置：违反 REV-013（业务规则不留在 ViewModel），故提取为 Feature 私有 UseCase。

## 影响范围

- `:domain`、`:data`、`:feature:home`、`:app`、`:core:common`（无接口变化）、`:docs-test`；
- 模块依赖图与 `modules.yaml` 无新增模块/依赖方向变化；
- 公开 API 快照变化（新增 Agent/Provider 契约、移除 Gomoku 契约）；
- 应用包名变化导致安装为新应用，原包用户数据通过设备端 `run-as` 迁移（已保留供应商配置）。

## 关联规范条款

四.2 / 四.3 / 六.1 / 六.4 / 十二.1~十二.5 / 十四.1~十四.6 / 十六.3 / ARCH-017 / ARCH-018 / ARCH-026 / ARCH-033 / REV-013 / REV-014 / REV-018

## 测试与迁移

- 新增 `AgentRepositoryImplTest`（请求/解析/重试/推理回退/错误）、`ProviderSettingsRepositoryIntegrationTest`；
- 更新 `HomeViewModelTest` 覆盖供应商保存归一化、Agent 成功与失败、聊天状态；`HomeReducerTest` 与 `HomeScreenContentTest` 去除五子棋用例并改测设置/聊天/供应商入口；
- 运行 `architectureCheck`、`publicApiCheck`、相关模块单元测试与 `:app:assembleDebug/Release` 验证；
- 旧包 `com.lhzkml.wuziqi` 卸载，`com.lhzkml.jasmineagent` 安装；DataStore 配置已迁移。

## 复审条件

当引入多供应商抽象、工具调用（function calling）或需要账号级隔离供应商配置时，重新评审本 ADR 并更新缓存/账号清理策略。
