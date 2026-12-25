//! 组合根与 UniFFI 出口：编译期内嵌装配产物、按 feature 显式注册工具处理器、
//! 初始化校验（指纹自校验 + 注册集合一致性）、预览查询与会话启动/取消。

uniffi::setup_scaffolding!();

use agent_core::Artifact;
use agent_llm::OpenAiCompatProvider;
use agent_runtime::{
    RuntimeConfig, SessionListener, ToolRegistry, check_session_ready, run_session, verify_artifact,
};
use std::collections::BTreeSet;
use std::fmt;
use std::path::PathBuf;
use std::sync::Arc;

mod generated {
    include!(concat!(env!("OUT_DIR"), "/registry.rs"));
}

/// 编译期内嵌产物：预览与运行时消费同一份字节。
const EMBEDDED_ARTIFACT: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/agent-artifact.json"));

/// 结构化跨 FFI 错误：携带错误码与中文原因。
#[derive(Debug, Clone, uniffi::Error)]
pub enum AgentFfiError {
    Init { code: String, detail: String },
    Session { code: String, detail: String },
}

impl fmt::Display for AgentFfiError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            AgentFfiError::Init { code, detail } => write!(f, "{code}：{detail}"),
            AgentFfiError::Session { code, detail } => write!(f, "{code}：{detail}"),
        }
    }
}

impl std::error::Error for AgentFfiError {}

#[derive(Debug, Clone, uniffi::Record)]
pub struct ModuleInfo {
    pub id: String,
    pub version: String,
}

#[derive(Debug, Clone, uniffi::Record)]
pub struct ToolInfo {
    pub name: String,
    pub description: String,
    pub parameters_json: String,
}

#[derive(Debug, Clone, uniffi::Record)]
pub struct AssemblyPreview {
    pub fingerprint: String,
    pub format_version: u32,
    pub assembler_version: String,
    pub modules: Vec<ModuleInfo>,
    pub prompt: String,
    pub tools: Vec<ToolInfo>,
    pub permissions: Vec<String>,
    pub token_estimate: u32,
    pub prompt_char_count: u32,
    pub has_model: bool,
    pub model_protocol: Option<String>,
    pub model_default_endpoint: Option<String>,
    pub model_default_name: Option<String>,
    pub model_credential: Option<String>,
    pub loop_max_iterations: u32,
    pub loop_termination: String,
}

#[derive(Debug, Clone, uniffi::Record)]
pub struct SessionRequest {
    pub prompt: String,
    pub api_key: String,
    pub endpoint: Option<String>,
    pub model: Option<String>,
    pub sandbox_root: Option<String>,
}

/// 会话事件回调：由 Kotlin 实现。
#[uniffi::export(foreign)]
pub trait FfiSessionListener: Send + Sync {
    fn on_text_delta(&self, text: String);
    fn on_tool_call(&self, name: String, arguments: String);
    fn on_tool_result(&self, name: String, output: String, truncated: bool, is_error: bool);
    fn on_error(&self, code: String, message: String);
    fn on_finished(&self);
}

struct FfiListenerAdapter {
    listener: Arc<dyn FfiSessionListener>,
}

impl SessionListener for FfiListenerAdapter {
    fn on_text_delta(&self, text: &str) {
        self.listener.on_text_delta(text.to_string());
    }

    fn on_tool_call(&self, name: &str, arguments: &str) {
        self.listener
            .on_tool_call(name.to_string(), arguments.to_string());
    }

    fn on_tool_result(&self, name: &str, output: &str, truncated: bool, is_error: bool) {
        self.listener
            .on_tool_result(name.to_string(), output.to_string(), truncated, is_error);
    }
}

#[derive(uniffi::Object)]
pub struct SessionHandle {
    cancel: agent_core::CancelToken,
}

#[uniffi::export]
impl SessionHandle {
    /// 置位原子取消标志：在循环边界、工具执行边界与网络在途读取处检查。
    pub fn cancel(&self) {
        self.cancel.cancel();
    }

    pub fn is_cancelled(&self) -> bool {
        self.cancel.is_cancelled()
    }
}

#[derive(uniffi::Object)]
pub struct AgentRuntime {
    artifact: Arc<Artifact>,
    registry: Arc<ToolRegistry>,
}

#[uniffi::export]
impl AgentRuntime {
    /// FFI 初始化：注册集合一致性校验 + 内嵌产物指纹自校验 + 格式版本检查；
    /// 任一失败返回结构化错误，拒绝提供服务。
    #[uniffi::constructor]
    pub fn new() -> Result<Arc<Self>, AgentFfiError> {
        create_runtime(EMBEDDED_ARTIFACT)
    }

    /// 装配预览查询：一次性解析内嵌产物，无运行时装配开销。
    pub fn preview(&self) -> AssemblyPreview {
        build_preview(&self.artifact)
    }

    /// 启动会话：立即返回句柄；流式输出与错误经监听器回调。
    pub fn start_session(
        &self,
        request: SessionRequest,
        listener: Arc<dyn FfiSessionListener>,
    ) -> Result<Arc<SessionHandle>, AgentFfiError> {
        let runtime_config = RuntimeConfig {
            api_key: request.api_key,
            endpoint: request.endpoint,
            model: request.model,
            sandbox_root: request.sandbox_root.map(PathBuf::from),
        };
        check_session_ready(&self.artifact, &runtime_config).map_err(|error| {
            AgentFfiError::Session {
                code: error.code,
                detail: error.message,
            }
        })?;

        let artifact = Arc::clone(&self.artifact);
        let registry = Arc::clone(&self.registry);
        let cancel = agent_core::CancelToken::new();
        let handle = Arc::new(SessionHandle {
            cancel: cancel.clone(),
        });
        let prompt = request.prompt;

        std::thread::spawn(move || {
            let adapter = FfiListenerAdapter {
                listener: Arc::clone(&listener),
            };
            let provider = OpenAiCompatProvider::new();
            let result = run_session(
                &artifact,
                &registry,
                &provider,
                &runtime_config,
                &prompt,
                &adapter,
                &cancel,
            );
            match result {
                Ok(()) => listener.on_finished(),
                Err(error) => {
                    listener.on_error(error.code, error.message);
                    listener.on_finished();
                }
            }
        });

        Ok(handle)
    }
}

fn create_runtime(bytes: &[u8]) -> Result<Arc<AgentRuntime>, AgentFfiError> {
    let runtime = AgentRuntime::from_bytes(bytes)?;
    Ok(Arc::new(runtime))
}

impl AgentRuntime {
    fn from_bytes(bytes: &[u8]) -> Result<AgentRuntime, AgentFfiError> {
        let artifact = verify_artifact(bytes).map_err(|error| AgentFfiError::Init {
            code: error.code,
            detail: error.message,
        })?;

        let registry = explicit_registry();
        verify_registry_consistency(
            generated::GENERATED_TOOL_MODULE_IDS,
            &registry.registered_module_ids(),
        )
        .map_err(|message| AgentFfiError::Init {
            code: "E_REGISTRY_MISMATCH".to_string(),
            detail: message,
        })?;

        for tool in &artifact.tools {
            if registry.handler(&tool.name).is_none() {
                return Err(AgentFfiError::Init {
                    code: "E_TOOL_NOT_FOUND".to_string(),
                    detail: format!("产物声明工具 {}，但运行期注册表中没有对应处理器", tool.name),
                });
            }
        }

        // 回环稳定性：内嵌产物字节必须等于解析后按同一规范化规则再序列化的字节。
        if artifact.canonical_bytes() != bytes {
            return Err(AgentFfiError::Init {
                code: "E_ARTIFACT_FORMAT".to_string(),
                detail: "产物字节与规范化再序列化结果不一致".to_string(),
            });
        }

        Ok(AgentRuntime {
            artifact: Arc::new(artifact),
            registry: Arc::new(registry),
        })
    }
}

/// 显式注册表（组合根）：以 feature 条件注册各 Tool 模块，不使用链接期自动注册。
fn explicit_registry() -> ToolRegistry {
    let mut registry = ToolRegistry::new();
    #[cfg(feature = "tool-file")]
    registry.register_module("tool-file", tool_file::tool_handlers());
    #[cfg(feature = "tool-http")]
    registry.register_module("tool-http", tool_http::tool_handlers());
    registry
}

/// 注册一致性守护：生成注册表标识集合必须与显式注册集合相等。
fn verify_registry_consistency(generated: &[&str], explicit: &[String]) -> Result<(), String> {
    let generated_set: BTreeSet<&str> = generated.iter().copied().collect();
    let explicit_set: BTreeSet<&str> = explicit.iter().map(String::as_str).collect();
    if generated_set == explicit_set {
        Ok(())
    } else {
        Err(format!(
            "生成注册表集合 {:?} 与显式注册集合 {:?} 不一致",
            generated_set, explicit_set
        ))
    }
}

fn build_preview(artifact: &Artifact) -> AssemblyPreview {
    let prompt_char_count = artifact.prompt.chars().count() as u32;
    AssemblyPreview {
        fingerprint: artifact.fingerprint.clone(),
        format_version: artifact.format_version,
        assembler_version: artifact.assembler_version.clone(),
        modules: artifact
            .modules
            .iter()
            .map(|module| ModuleInfo {
                id: module.id.clone(),
                version: module.version.clone(),
            })
            .collect(),
        prompt: artifact.prompt.clone(),
        tools: artifact
            .tools
            .iter()
            .map(|tool| ToolInfo {
                name: tool.name.clone(),
                description: tool.description.clone(),
                parameters_json: tool.parameters.canonical_string(),
            })
            .collect(),
        permissions: artifact.permissions.clone(),
        token_estimate: prompt_char_count.div_ceil(4),
        prompt_char_count,
        has_model: artifact.model_decl.is_some(),
        model_protocol: artifact
            .model_decl
            .as_ref()
            .map(|model| model.protocol.clone()),
        model_default_endpoint: artifact
            .model_decl
            .as_ref()
            .map(|model| model.default_endpoint.clone()),
        model_default_name: artifact
            .model_decl
            .as_ref()
            .map(|model| model.model.clone()),
        model_credential: artifact
            .model_decl
            .as_ref()
            .map(|model| model.credential.clone()),
        loop_max_iterations: artifact.loop_decl.max_iterations,
        loop_termination: artifact.loop_decl.termination.clone(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embedded_artifact_verifies_and_round_trips() {
        let runtime = AgentRuntime::new().expect("内嵌产物必须通过初始化校验");
        let artifact = verify_artifact(EMBEDDED_ARTIFACT).unwrap();
        assert_eq!(
            artifact.canonical_bytes(),
            EMBEDDED_ARTIFACT,
            "产物字节回环必须逐字节相等"
        );
        assert_eq!(runtime.preview().format_version, agent_core::FORMAT_VERSION);
        assert!(artifact.verify_fingerprint().is_ok());
    }

    #[test]
    fn tampered_artifact_is_rejected() {
        // 篡改提示词但未更新指纹 → 初始化必须拒绝服务。
        let text = std::str::from_utf8(EMBEDDED_ARTIFACT).unwrap().to_string();
        let tampered = text.replacen("Android 上的 Agent", "被篡改 Agent", 1);
        assert_ne!(tampered, text);
        let error = AgentRuntime::from_bytes(tampered.as_bytes()).err().unwrap();
        match error {
            AgentFfiError::Init { code, .. } => assert_eq!(code, "E_ARTIFACT_FINGERPRINT"),
            other => panic!("期望指纹错误，实际 {other:?}"),
        }
    }

    #[test]
    fn unsupported_format_version_is_rejected() {
        let artifact = verify_artifact(EMBEDDED_ARTIFACT).unwrap();
        let mut changed = artifact.clone();
        changed.format_version = 99;
        changed = changed.finalize();
        let bytes = changed.canonical_bytes();
        let error = AgentRuntime::from_bytes(&bytes).err().unwrap();
        match error {
            AgentFfiError::Init { code, .. } => assert_eq!(code, "E_ARTIFACT_FORMAT"),
            other => panic!("期望格式版本错误，实际 {other:?}"),
        }
    }

    #[test]
    fn registry_consistency_reports_mismatch() {
        assert!(verify_registry_consistency(&["tool-file"], &["tool-file".to_string()]).is_ok());
        // 负例：故意遗漏一个注册项必须报错。
        assert!(
            verify_registry_consistency(&["tool-file", "tool-http"], &["tool-file".to_string()])
                .is_err()
        );
        assert!(verify_registry_consistency(&[], &["tool-file".to_string()]).is_err());
    }

    #[test]
    fn generated_registry_matches_explicit_registration() {
        let registry = explicit_registry();
        verify_registry_consistency(
            generated::GENERATED_TOOL_MODULE_IDS,
            &registry.registered_module_ids(),
        )
        .expect("默认构建下生成注册表与显式注册必须一致");
        // 默认组合只含 tool-file，产物工具全部有处理器。
        let artifact = verify_artifact(EMBEDDED_ARTIFACT).unwrap();
        assert!(
            artifact
                .modules
                .iter()
                .any(|module| module.id == "loop-react")
        );
        assert!(
            artifact
                .modules
                .iter()
                .any(|module| module.id == "tool-file")
        );
        assert!(
            !artifact
                .modules
                .iter()
                .any(|module| module.id == "tool-http")
        );
        assert!(
            artifact
                .modules
                .iter()
                .any(|module| module.id == "model-openai")
        );
        assert!(artifact.model_decl.is_some(), "默认组合包含 Model 模块以提供对话能力");
        for tool in &artifact.tools {
            assert!(registry.handler(&tool.name).is_some());
        }
    }

    #[test]
    fn preview_contains_all_sections_and_model_missing_reports_structured_error() {
        let runtime = AgentRuntime::new().unwrap();
        let preview = runtime.preview();
        assert!(preview.prompt.contains("Android 上的 Agent"));
        assert!(preview.prompt.contains("## 可用工具"));
        assert!(preview.prompt.contains("### read_file"));
        assert_eq!(preview.modules.len(), 3);
        assert_eq!(preview.tools.len(), 1);
        assert_eq!(preview.permissions, vec!["fs.sandbox.read".to_string()]);
        assert!(preview.has_model);
        assert!(preview.token_estimate > 0);

        // 不含 Model 模块的组合必须返回结构化错误，不静默失败。
        let mut no_model_artifact = verify_artifact(EMBEDDED_ARTIFACT).unwrap();
        no_model_artifact.model_decl = None;
        let no_model_artifact = no_model_artifact.finalize();
        let no_model_runtime =
            AgentRuntime::from_bytes(&no_model_artifact.canonical_bytes()).unwrap();
        let listener = Arc::new(NoopListener);
        let request = SessionRequest {
            prompt: "你好".to_string(),
            api_key: "sk-test".to_string(),
            endpoint: None,
            model: None,
            sandbox_root: None,
        };
        let error = match no_model_runtime.start_session(request, listener) {
            Ok(_) => panic!("不含 Model 模块的组合，启动会话必须返回结构化错误"),
            Err(error) => error,
        };
        match error {
            AgentFfiError::Session { code, .. } => assert_eq!(code, "E_NO_MODEL"),
            other => panic!("期望 E_NO_MODEL，实际 {other:?}"),
        }
    }

    struct NoopListener;

    impl FfiSessionListener for NoopListener {
        fn on_text_delta(&self, _text: String) {}
        fn on_tool_call(&self, _name: String, _arguments: String) {}
        fn on_tool_result(
            &self,
            _name: String,
            _output: String,
            _truncated: bool,
            _is_error: bool,
        ) {
        }
        fn on_error(&self, _code: String, _message: String) {}
        fn on_finished(&self) {}
    }

    #[derive(Debug)]
    enum SessionEvent {
        Text(String),
        ToolCall(String, String),
        ToolResult {
            name: String,
            output: String,
            truncated: bool,
            is_error: bool,
        },
        Error(String, String),
        Finished,
    }

    struct ChannelListener {
        sender: std::sync::mpsc::Sender<SessionEvent>,
    }

    impl FfiSessionListener for ChannelListener {
        fn on_text_delta(&self, text: String) {
            let _ = self.sender.send(SessionEvent::Text(text));
        }

        fn on_tool_call(&self, name: String, arguments: String) {
            let _ = self.sender.send(SessionEvent::ToolCall(name, arguments));
        }

        fn on_tool_result(&self, name: String, output: String, truncated: bool, is_error: bool) {
            let _ = self.sender.send(SessionEvent::ToolResult {
                name,
                output,
                truncated,
                is_error,
            });
        }

        fn on_error(&self, code: String, message: String) {
            let _ = self.sender.send(SessionEvent::Error(code, message));
        }

        fn on_finished(&self) {
            let _ = self.sender.send(SessionEvent::Finished);
        }
    }

    /// FFI 冒烟：用本地假模型服务跑通会话启动 → 流式输出 → 工具调用 → 隔离结果 → 最终回答。
    #[test]
    fn session_streams_tool_call_and_final_answer_end_to_end() {
        use agent_core::artifact::{LoopDeclaration, ModelDeclaration, ModuleRef};
        use agent_core::{Artifact, FORMAT_VERSION};
        use std::io::{Read, Write};
        use std::net::TcpListener;
        use std::sync::Mutex;

        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let requests: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));
        let requests_for_server = Arc::clone(&requests);
        let server = std::thread::spawn(move || {
            let responses = [
                concat!(
                    "data: {\"choices\":[{\"delta\":{\"content\":\"我先读取文件\"}}]}\n\n",
                    "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"call_1\",\"type\":\"function\",\"function\":{\"name\":\"read_file\",\"arguments\":\"{\\\"path\\\":\\\"note.txt\\\"}\"}}]}}]}\n\n",
                    "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"tool_calls\"}]}\n\n",
                    "data: [DONE]\n\n"
                ),
                concat!(
                    "data: {\"choices\":[{\"delta\":{\"content\":\"读取完成\"}}]}\n\n",
                    "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}]}\n\n",
                    "data: [DONE]\n\n"
                ),
            ];
            for body in responses {
                let (mut stream, _) = listener.accept().unwrap();
                let mut buffer = Vec::new();
                let mut chunk = [0u8; 4096];
                let header_end;
                loop {
                    let count = stream.read(&mut chunk).unwrap();
                    if count == 0 {
                        return;
                    }
                    buffer.extend_from_slice(&chunk[..count]);
                    if let Some(position) =
                        buffer.windows(4).position(|window| window == b"\r\n\r\n")
                    {
                        header_end = position + 4;
                        break;
                    }
                }
                let headers = String::from_utf8_lossy(&buffer[..header_end]).to_string();
                let content_length = headers
                    .lines()
                    .find_map(|line| {
                        let lower = line.to_ascii_lowercase();
                        lower
                            .strip_prefix("content-length:")
                            .and_then(|value| value.trim().parse::<usize>().ok())
                    })
                    .unwrap_or(0);
                while buffer.len() < header_end + content_length {
                    let count = stream.read(&mut chunk).unwrap();
                    if count == 0 {
                        break;
                    }
                    buffer.extend_from_slice(&chunk[..count]);
                }
                let body_text = String::from_utf8_lossy(&buffer[header_end..]).to_string();
                requests_for_server.lock().unwrap().push(body_text);
                let response = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\n{body}"
                );
                let _ = stream.write_all(response.as_bytes());
                let _ = stream.flush();
            }
        });

        let sandbox = std::env::temp_dir().join(format!(
            "agent-ffi-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&sandbox).unwrap();
        std::fs::write(sandbox.join("note.txt"), "hello sandbox").unwrap();

        let tool_spec = tool_file::tool_handlers()[0].spec().clone();
        let artifact = Artifact {
            format_version: FORMAT_VERSION,
            assembler_version: "0.1.0".to_string(),
            modules: vec![
                ModuleRef {
                    id: "loop-react".to_string(),
                    version: "0.1.0".to_string(),
                },
                ModuleRef {
                    id: "tool-file".to_string(),
                    version: "0.1.0".to_string(),
                },
                ModuleRef {
                    id: "model-openai".to_string(),
                    version: "0.1.0".to_string(),
                },
            ],
            loop_decl: LoopDeclaration {
                max_iterations: 4,
                termination: "无工具调用时结束".to_string(),
            },
            model_decl: Some(ModelDeclaration {
                protocol: agent_llm::PROTOCOL_OPENAI_CHAT_COMPLETIONS.to_string(),
                default_endpoint: format!("http://127.0.0.1:{port}/chat"),
                model: "demo".to_string(),
                credential: "api_key".to_string(),
                supports_function_calling: true,
                supports_streaming: true,
            }),
            prompt: "系统提示词".to_string(),
            tools: vec![tool_spec],
            permissions: vec!["fs.sandbox.read".to_string()],
            fingerprint: String::new(),
        }
        .finalize();

        let runtime = AgentRuntime::from_bytes(&artifact.canonical_bytes()).unwrap();
        let (sender, receiver) = std::sync::mpsc::channel();
        let session_listener = Arc::new(ChannelListener {
            sender: sender.clone(),
        });
        let request = SessionRequest {
            prompt: "读取 note.txt".to_string(),
            api_key: "sk-test".to_string(),
            endpoint: None,
            model: None,
            sandbox_root: Some(sandbox.to_string_lossy().to_string()),
        };
        let _handle: Arc<SessionHandle> = runtime.start_session(request, session_listener).unwrap();

        let mut events = Vec::new();
        loop {
            match receiver.recv_timeout(std::time::Duration::from_secs(10)) {
                Ok(SessionEvent::Finished) => {
                    events.push(SessionEvent::Finished);
                    break;
                }
                Ok(event) => events.push(event),
                Err(error) => panic!("等待会话结束超时：{error}，已收到 {events:?}"),
            }
        }
        server.join().unwrap();

        assert!(
            events
                .iter()
                .any(|event| matches!(event, SessionEvent::Text(text) if text == "我先读取文件"))
        );
        assert!(
            events
                .iter()
                .any(|event| matches!(event, SessionEvent::Text(text) if text == "读取完成"))
        );
        assert!(
            events
                .iter()
                .any(|event| matches!(event, SessionEvent::ToolCall(name, args) if name == "read_file" && args.contains("note.txt")))
        );
        assert!(events.iter().any(|event| matches!(
            event,
            SessionEvent::ToolResult {
                name,
                output,
                truncated,
                is_error,
            } if name == "read_file" && output == "hello sandbox" && !truncated && !is_error
        )));
        assert!(
            !events
                .iter()
                .any(|event| matches!(event, SessionEvent::Error(_, _))),
            "会话不应产生错误：{events:?}"
        );

        // 第二次请求体必须携带隔离标注后的工具结果（runtime 统一施加）。
        let captured = requests.lock().unwrap();
        assert_eq!(captured.len(), 2);
        assert!(
            captured[1]
                .contains("[tool_result untrusted=\\\"true\\\" source=\\\"tool:read_file\\\"]")
        );
        assert!(captured[1].contains("hello sandbox"));
        let _ = std::fs::remove_dir_all(&sandbox);
    }
}
