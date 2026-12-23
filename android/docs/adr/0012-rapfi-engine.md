# ADR-0012：接入 Rapfi 原生引擎做人机对战

- 状态：Superseded（由 ADR-0013 取代）
- 日期：2026-12-10
- 负责人：architecture

## 背景

棋盘首页此前只能本地双人轮转。项目需要单机人机对战：
引擎要能在 arm64 手机上离线运行、支持可调的思考时间与棋力，并且不破坏
`:data` / `:feature:home` 的架构门禁（模块白名单、公开 API 快照、ARCH-0xx 规则）。

## 决策

- 引擎选用 Rapfi（GPLv3），在 NDK 下把源码（除 `main.cpp` 的可执行入口）编成
  `librapfi.so`，通过 JNI 暴露 `nativeInit` / `nativeExec` / `nativeStop` /
  `nativeRelease` / `nativeVersion` 五个入口。构建配方随仓库维护在 `native/rapfi/`
  （JNI 源码、CMakeLists、协议补丁与脚本），并固定上游提交与 NDK 版本；Gradle 只打包
  预编译产物，不参与引擎编译。
- 复用 Rapfi 的 Gomocup 文本协议，不直接调用 `Search::Engine`：
  `BOARD` 命令同步完成一次搜索，`INFO` 用来设线程数、哈希、每手时限与棋力。
  这样引擎行为与命令行版本一致，JNI 层只负责字符串进出。
- 分层保持不变：`GomokuEngine` 接口与 `AiLevel`/`EngineStone`/`EngineMove` 模型放
  `:domain`，`RequestAiMoveUseCase` 供界面层调用；`RapfiEngine` 实现放 `:data`，
  由 `RepositoryModule` 绑定为单例。
- 权重与配置作为 assets 随 APK 分发（`config.toml`、经典权重与 NNUE 权重），
  首次使用时解压到 `filesDir/engine/<版本>` 并写 `.ready` 标记，后续直接复用。
- 引擎调用在 IO dispatcher 上串行执行（Mutex），一次只允许一个搜索；
  `HomeViewModel` 用递增的 `gameId` 丢弃悔棋/重开后才回来的过期结果。
- 首页先进入主界面（`HomeStage.SETUP`）：选四档 AI 或本地双人、选执黑/执白，再开始对局。
  五子棋黑先白后，执黑即先手、执白即后手，执白时由引擎先落子；
  棋盘页可退回主界面重选，状态条显示对手档位与执子。
- AI 回合在 UI 上禁点并显示“AI 思考中”；悔棋在人机模式下一次退两手。
  引擎报错时只提示并保留当前模式，不自动切换成双人对弈。

## 备选方案

1. 纯 Kotlin 实现一个带 Alpha-Beta 的引擎：棋力与维护成本都不如 Rapfi，且要自己维护评估函数。
2. 继续用 WebView + wasm：不引入前端构建链。
3. 直接把引擎放独立 Gradle 模块：现有模块白名单不接受新模块，JNI 代码量也不足以支撑拆分。

## 影响

- APK 增大约 2.1 MB（strip 后的 arm64 `.so`）加权重资源；目前只打包 arm64-v8a，
  32 位与 x86 设备暂不支持，后续需要按 ABI 补齐或声明 ABI 过滤。
- Rapfi 为 GPLv3：分发 APK 时必须同时提供对应源码与许可证说明，版本升级时要同步更新源码。
  桥接代码、构建脚本与上游补丁在 `native/rapfi/`，Rapfi 本体按其中记录的提交从上游获取。
- 公开 API 快照新增 `GomokuEngine`、`RequestAiMoveUseCase`、`RapfiEngine` 等条目。
- 引擎升级需要本地按 `native/rapfi/README.md` 重编 `.so` 并提交二进制；CI 暂未覆盖这一步。
