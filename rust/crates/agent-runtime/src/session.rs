//! 会话执行：ReAct 循环、工具调度、参数校验、能力推导与权限强制、取消、输出隔离与截断。

use crate::net::ControlledNetworkExecutor;
use crate::registry::ToolRegistry;
use agent_core::artifact::FORMAT_VERSION;
use agent_core::capability::permissions_allow;
use agent_core::schema::validate_instance;
use agent_core::tool::{ToolCall, ToolContext, ToolError, ToolHandler, ToolOutput};
use agent_core::{Artifact, CancelToken, Json};
use agent_llm::{ChatMessage, ChatRequest, ModelError, ModelProvider, Role};
use std::fmt;
use std::path::PathBuf;

/// 工具输出进入上下文的单条上限（字符数）；由 runtime 统一截断并标注。
pub const MAX_TOOL_OUTPUT_CHARS: usize = 8000;

const ISOLATION_OPEN: &str = "[tool_result untrusted=\"true\" source=\"tool:{name}\"]";
const ISOLATION_CLOSE: &str = "[/tool_result]";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RuntimeError {
    pub code: String,
    pub message: String,
}

impl RuntimeError {
    pub fn new(code: &str, message: impl Into<String>) -> Self {
        Self {
            code: code.to_string(),
            message: message.into(),
        }
    }
}

impl fmt::Display for RuntimeError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "[{}] {}", self.code, self.message)
    }
}

impl std::error::Error for RuntimeError {}

/// 会话事件回调：由 FFI 适配到 Kotlin。
pub trait SessionListener: Send + Sync {
    fn on_text_delta(&self, text: &str);
    fn on_tool_call(&self, name: &str, arguments: &str);
    fn on_tool_result(&self, name: &str, output: &str, truncated: bool, is_error: bool);
}

/// 运行时配置：模型凭据与端点/模型覆盖，不进入装配产物与指纹。
#[derive(Debug, Clone, Default)]
pub struct RuntimeConfig {
    pub api_key: String,
    pub endpoint: Option<String>,
    pub model: Option<String>,
    pub sandbox_root: Option<PathBuf>,
}

/// 校验内嵌产物：解析 → 格式版本 → 指纹复算。
pub fn verify_artifact(bytes: &[u8]) -> Result<Artifact, RuntimeError> {
    let artifact = Artifact::parse_bytes(bytes).map_err(|error| {
        RuntimeError::new("E_ARTIFACT_FORMAT", format!("产物解析失败：{error}"))
    })?;
    if artifact.format_version != FORMAT_VERSION {
        return Err(RuntimeError::new(
            "E_ARTIFACT_FORMAT",
            format!(
                "不支持的产物格式版本 {}（运行时支持 {}）",
                artifact.format_version, FORMAT_VERSION
            ),
        ));
    }
    artifact
        .verify_fingerprint()
        .map_err(|error| RuntimeError::new("E_ARTIFACT_FINGERPRINT", error))?;
    Ok(artifact)
}

/// 会话启动前置检查：组合是否含 Model 模块、协议是否受支持、凭据是否已配置。
pub fn check_session_ready(
    artifact: &Artifact,
    config: &RuntimeConfig,
) -> Result<(), RuntimeError> {
    let Some(model) = &artifact.model_decl else {
        return Err(RuntimeError::new(
            "E_NO_MODEL",
            "当前组合不含 Model 模块，无法发起对话。请向 preset 加入 Model 模块（如 model-openai）并重新装配。",
        ));
    };
    if !agent_llm::is_protocol_supported(&model.protocol) {
        return Err(RuntimeError::new(
            "E_MODEL_PROTOCOL_UNSUPPORTED",
            format!(
                "模型协议 {} 不受当前运行时支持，支持的协议：{}",
                model.protocol,
                agent_llm::supported_protocols().join("、")
            ),
        ));
    }
    if config.api_key.trim().is_empty() {
        return Err(RuntimeError::new(
            "E_NO_CREDENTIAL",
            format!(
                "未配置模型凭据（{}）。请配置凭据后重试；凭据属于运行时配置，不进入装配产物。",
                model.credential
            ),
        ));
    }
    Ok(())
}

/// 运行一次会话。成功返回 `Ok(())`；取消与模型错误以结构化错误返回。
pub fn run_session(
    artifact: &Artifact,
    registry: &ToolRegistry,
    provider: &dyn ModelProvider,
    config: &RuntimeConfig,
    user_prompt: &str,
    listener: &dyn SessionListener,
    cancel: &CancelToken,
) -> Result<(), RuntimeError> {
    if cancel.is_cancelled() {
        return Err(RuntimeError::new("E_CANCELLED", "会话已取消"));
    }
    check_session_ready(artifact, config)?;
    let model = artifact
        .model_decl
        .as_ref()
        .expect("前置检查已确认 Model 模块存在");
    for tool in &artifact.tools {
        if registry.handler(&tool.name).is_none() {
            return Err(RuntimeError::new(
                "E_TOOL_NOT_FOUND",
                format!("工具 {} 未在运行期注册表中注册处理器", tool.name),
            ));
        }
    }

    let endpoint = config
        .endpoint
        .clone()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| model.default_endpoint.clone());
    let model_name = config
        .model
        .clone()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| model.model.clone());

    let network_executor = ControlledNetworkExecutor::new(&artifact.permissions);
    let mut messages = vec![
        ChatMessage::text(Role::System, &artifact.prompt),
        ChatMessage::text(Role::User, user_prompt),
    ];
    let max_iterations = artifact.loop_decl.max_iterations.max(1);

    for _ in 0..max_iterations {
        if cancel.is_cancelled() {
            return Err(RuntimeError::new("E_CANCELLED", "会话已取消"));
        }
        let request = ChatRequest {
            endpoint: endpoint.clone(),
            api_key: config.api_key.clone(),
            model: model_name.clone(),
            messages: messages.clone(),
            tools: artifact.tools.clone(),
            stream: model.supports_streaming,
        };
        let mut on_delta = |delta: &str| listener.on_text_delta(delta);
        let response = provider
            .complete(&request, cancel, &mut on_delta)
            .map_err(|error| map_model_error(error, cancel))?;
        if cancel.is_cancelled() {
            return Err(RuntimeError::new("E_CANCELLED", "会话已取消"));
        }
        if response.tool_calls.is_empty() {
            return Ok(());
        }
        messages.push(ChatMessage::assistant_with_tool_calls(
            response.content.clone(),
            response.tool_calls.clone(),
        ));
        for call in &response.tool_calls {
            if cancel.is_cancelled() {
                return Err(RuntimeError::new("E_CANCELLED", "会话已取消"));
            }
            listener.on_tool_call(&call.name, &call.arguments);
            let outcome =
                execute_tool(artifact, registry, &network_executor, config, call, cancel)?;
            listener.on_tool_result(
                &call.name,
                &outcome.display,
                outcome.truncated,
                outcome.is_error,
            );
            let isolated = isolate_tool_output(&call.name, &outcome.model_body, outcome.truncated);
            messages.push(ChatMessage::tool_result(call.id.clone(), isolated));
        }
    }

    if cancel.is_cancelled() {
        return Err(RuntimeError::new("E_CANCELLED", "会话已取消"));
    }
    Err(RuntimeError::new(
        "E_MAX_ITERATIONS",
        format!("已达到最大迭代数 {max_iterations}，会话终止"),
    ))
}

fn map_model_error(error: ModelError, cancel: &CancelToken) -> RuntimeError {
    if cancel.is_cancelled() {
        return RuntimeError::new("E_CANCELLED", "会话已取消");
    }
    match error {
        ModelError::Cancelled => RuntimeError::new("E_CANCELLED", "会话已取消"),
        ModelError::Config(message) => RuntimeError::new("E_MODEL_CONFIG", message),
        ModelError::Http(message) => RuntimeError::new("E_MODEL_UNAVAILABLE", message),
        ModelError::Protocol(message) => RuntimeError::new("E_MODEL_PROTOCOL", message),
    }
}

struct ToolOutcome {
    display: String,
    model_body: String,
    truncated: bool,
    is_error: bool,
}

fn execute_tool(
    artifact: &Artifact,
    registry: &ToolRegistry,
    network_executor: &ControlledNetworkExecutor,
    config: &RuntimeConfig,
    call: &ToolCall,
    cancel: &CancelToken,
) -> Result<ToolOutcome, RuntimeError> {
    let Some(spec) = artifact.tools.iter().find(|tool| tool.name == call.name) else {
        return Err(RuntimeError::new(
            "E_TOOL_NOT_FOUND",
            format!("模型请求了产物中不存在的工具：{}", call.name),
        ));
    };
    let Some(handler) = registry.handler(&call.name) else {
        return Err(RuntimeError::new(
            "E_TOOL_NOT_FOUND",
            format!("工具 {} 未在运行期注册表中注册处理器", call.name),
        ));
    };

    let execution: Result<ToolOutput, ToolError> = (|| {
        if cancel.is_cancelled() {
            return Err(ToolError::Cancelled);
        }
        let arguments_text = if call.arguments.trim().is_empty() {
            "{}"
        } else {
            call.arguments.trim()
        };
        let arguments = Json::parse(arguments_text).map_err(|error| {
            ToolError::InvalidArguments(format!("工具参数不是合法 JSON：{error}"))
        })?;
        validate_instance(&spec.parameters, &arguments)
            .map_err(|errors| ToolError::InvalidArguments(errors.join("；")))?;
        // 能力推导函数属于模块可信代码，由 runtime 在工具执行入口调用。
        let required = handler.capabilities(&arguments)?;
        for capability in &required {
            if !permissions_allow(&artifact.permissions, capability) {
                return Err(ToolError::PermissionDenied(format!(
                    "能力 {capability} 未被组合权限授予"
                )));
            }
        }
        let context = ToolContext {
            sandbox_root: config.sandbox_root.as_deref(),
            network: Some(network_executor),
            cancel,
        };
        let output = handler.execute(&arguments, &context)?;
        if cancel.is_cancelled() {
            return Err(ToolError::Cancelled);
        }
        Ok(output)
    })();

    match execution {
        Ok(output) => {
            let (body, truncated) = truncate_chars(&output.content, MAX_TOOL_OUTPUT_CHARS);
            Ok(ToolOutcome {
                display: body.clone(),
                model_body: body,
                truncated,
                is_error: false,
            })
        }
        Err(ToolError::Cancelled) => Err(RuntimeError::new("E_CANCELLED", "会话已取消")),
        Err(error) => {
            let structured = Json::obj([
                ("ok", Json::Bool(false)),
                ("error_code", Json::str(error.code())),
                ("error", Json::str(error.to_string())),
            ])
            .canonical_string();
            Ok(ToolOutcome {
                display: structured.clone(),
                model_body: structured,
                truncated: false,
                is_error: true,
            })
        }
    }
}

fn truncate_chars(text: &str, max_chars: usize) -> (String, bool) {
    if text.chars().count() <= max_chars {
        (text.to_string(), false)
    } else {
        (text.chars().take(max_chars).collect(), true)
    }
}

/// 工具输出进入上下文时的隔离标注与限量：由 runtime 统一施加，模块无法旁路。
pub fn isolate_tool_output(name: &str, body: &str, truncated: bool) -> String {
    let sanitized = sanitize_tool_output(body);
    let mut content = format!("{}\n{}", ISOLATION_OPEN.replace("{name}", name), sanitized);
    if truncated {
        content.push_str("\n[工具输出超过上限，已截断]");
    }
    content.push('\n');
    content.push_str(ISOLATION_CLOSE);
    content
}

fn sanitize_tool_output(body: &str) -> String {
    let mut sanitized = body.replace(ISOLATION_CLOSE, "[已转义的结束标记]");
    sanitized = sanitized.replace("[tool_result", "[已转义的开始标记]");
    sanitized
}

#[allow(dead_code)]
fn _assert_handler_trait_object_safe(_: &dyn ToolHandler) {}

#[cfg(test)]
mod tests {
    use super::*;
    use agent_core::artifact::{LoopDeclaration, ModelDeclaration, ModuleRef};
    use agent_core::manifest::ToolSpec;
    use agent_llm::ChatResponse;
    use std::collections::VecDeque;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Arc, Mutex};

    struct RecordingListener {
        deltas: Mutex<Vec<String>>,
        tool_calls: Mutex<Vec<(String, String)>>,
        tool_results: Mutex<Vec<(String, String, bool, bool)>>,
    }

    impl RecordingListener {
        fn new() -> Self {
            Self {
                deltas: Mutex::new(Vec::new()),
                tool_calls: Mutex::new(Vec::new()),
                tool_results: Mutex::new(Vec::new()),
            }
        }
    }

    impl SessionListener for RecordingListener {
        fn on_text_delta(&self, text: &str) {
            self.deltas.lock().unwrap().push(text.to_string());
        }

        fn on_tool_call(&self, name: &str, arguments: &str) {
            self.tool_calls
                .lock()
                .unwrap()
                .push((name.to_string(), arguments.to_string()));
        }

        fn on_tool_result(&self, name: &str, output: &str, truncated: bool, is_error: bool) {
            self.tool_results.lock().unwrap().push((
                name.to_string(),
                output.to_string(),
                truncated,
                is_error,
            ));
        }
    }

    struct ScriptedProvider {
        responses: Mutex<VecDeque<ChatResponse>>,
        requests: Mutex<Vec<ChatRequest>>,
        cancel_during_call: Mutex<Option<CancelToken>>,
    }

    impl ScriptedProvider {
        fn new(responses: Vec<ChatResponse>) -> Self {
            Self {
                responses: Mutex::new(responses.into()),
                requests: Mutex::new(Vec::new()),
                cancel_during_call: Mutex::new(None),
            }
        }

        fn cancel_during_call(&self, token: CancelToken) {
            *self.cancel_during_call.lock().unwrap() = Some(token);
        }

        fn requests(&self) -> Vec<ChatRequest> {
            self.requests.lock().unwrap().clone()
        }
    }

    impl ModelProvider for ScriptedProvider {
        fn complete(
            &self,
            request: &ChatRequest,
            cancel: &CancelToken,
            on_delta: &mut dyn FnMut(&str),
        ) -> Result<ChatResponse, ModelError> {
            self.requests.lock().unwrap().push(request.clone());
            let cancel_trigger = self.cancel_during_call.lock().unwrap().clone();
            if let Some(token) = cancel_trigger {
                token.cancel();
            }
            if cancel.is_cancelled() {
                return Err(ModelError::Cancelled);
            }
            let response = self
                .responses
                .lock()
                .unwrap()
                .pop_front()
                .unwrap_or(ChatResponse {
                    content: String::new(),
                    tool_calls: Vec::new(),
                    finish_reason: Some("stop".to_string()),
                });
            if !response.content.is_empty() {
                on_delta(&response.content);
            }
            Ok(response)
        }
    }

    struct FakeTool {
        spec: ToolSpec,
        capabilities: Vec<String>,
        output: String,
        executed: Arc<AtomicBool>,
        cancel_on_execute: Option<CancelToken>,
    }

    impl ToolHandler for FakeTool {
        fn spec(&self) -> &ToolSpec {
            &self.spec
        }

        fn capabilities(&self, _args: &Json) -> Result<Vec<String>, ToolError> {
            Ok(self.capabilities.clone())
        }

        fn execute(&self, _args: &Json, _ctx: &ToolContext<'_>) -> Result<ToolOutput, ToolError> {
            self.executed.store(true, Ordering::SeqCst);
            if let Some(token) = &self.cancel_on_execute {
                token.cancel();
            }
            Ok(ToolOutput {
                content: self.output.clone(),
            })
        }
    }

    fn echo_spec() -> ToolSpec {
        ToolSpec {
            name: "read_file".to_string(),
            description: "读取文件".to_string(),
            parameters: Json::parse(
                r#"{"type":"object","properties":{"path":{"type":"string"}},"required":["path"],"additionalProperties":false}"#,
            )
            .unwrap(),
        }
    }

    fn model_decl(protocol: &str) -> ModelDeclaration {
        ModelDeclaration {
            protocol: protocol.to_string(),
            default_endpoint: "https://example.com/v1/chat/completions".to_string(),
            model: "demo".to_string(),
            credential: "api_key".to_string(),
            supports_function_calling: true,
            supports_streaming: true,
        }
    }

    fn artifact(
        tools: Vec<ToolSpec>,
        permissions: Vec<&str>,
        model: Option<ModelDeclaration>,
        max_iterations: u32,
    ) -> Artifact {
        Artifact {
            format_version: FORMAT_VERSION,
            assembler_version: "0.1.0".to_string(),
            modules: vec![ModuleRef {
                id: "loop-react".to_string(),
                version: "0.1.0".to_string(),
            }],
            loop_decl: LoopDeclaration {
                max_iterations,
                termination: "终止".to_string(),
            },
            model_decl: model,
            prompt: "系统提示词".to_string(),
            tools,
            permissions: permissions.into_iter().map(str::to_string).collect(),
            fingerprint: String::new(),
        }
        .finalize()
    }

    fn config(api_key: &str) -> RuntimeConfig {
        RuntimeConfig {
            api_key: api_key.to_string(),
            endpoint: None,
            model: None,
            sandbox_root: None,
        }
    }

    fn registry_with(tool: FakeTool) -> ToolRegistry {
        let mut registry = ToolRegistry::new();
        registry.register_module("tool-file", vec![Arc::new(tool)]);
        registry
    }

    fn tool_call(call_id: &str, arguments: &str) -> ChatResponse {
        ChatResponse {
            content: String::new(),
            tool_calls: vec![agent_core::ToolCall {
                id: call_id.to_string(),
                name: "read_file".to_string(),
                arguments: arguments.to_string(),
            }],
            finish_reason: Some("tool_calls".to_string()),
        }
    }

    #[test]
    fn rejects_missing_model_credential_and_protocol() {
        let registry = ToolRegistry::new();
        let provider = ScriptedProvider::new(Vec::new());
        let cancel = CancelToken::new();
        let listener = RecordingListener::new();

        let no_model = artifact(Vec::new(), Vec::new(), None, 4);
        let error = run_session(
            &no_model,
            &registry,
            &provider,
            &config("k"),
            "hi",
            &listener,
            &cancel,
        )
        .unwrap_err();
        assert_eq!(error.code, "E_NO_MODEL");

        let artifact_with_model = artifact(
            Vec::new(),
            Vec::new(),
            Some(model_decl(agent_llm::PROTOCOL_OPENAI_CHAT_COMPLETIONS)),
            4,
        );
        let error = run_session(
            &artifact_with_model,
            &registry,
            &provider,
            &config("  "),
            "hi",
            &listener,
            &cancel,
        )
        .unwrap_err();
        assert_eq!(error.code, "E_NO_CREDENTIAL");

        let bad_protocol = artifact(
            Vec::new(),
            Vec::new(),
            Some(model_decl("anthropic-messages")),
            4,
        );
        let error = run_session(
            &bad_protocol,
            &registry,
            &provider,
            &config("k"),
            "hi",
            &listener,
            &cancel,
        )
        .unwrap_err();
        assert_eq!(error.code, "E_MODEL_PROTOCOL_UNSUPPORTED");
    }

    #[test]
    fn runs_react_loop_with_tool_then_final_answer() {
        let executed = Arc::new(AtomicBool::new(false));
        let tool = FakeTool {
            spec: echo_spec(),
            capabilities: vec!["fs.sandbox.read".to_string()],
            output: "文件内容".to_string(),
            executed: executed.clone(),
            cancel_on_execute: None,
        };
        let registry = registry_with(tool);
        let provider = ScriptedProvider::new(vec![
            tool_call("call_1", r#"{"path":"a.txt"}"#),
            ChatResponse {
                content: "最终回答".to_string(),
                tool_calls: Vec::new(),
                finish_reason: Some("stop".to_string()),
            },
        ]);
        let cancel = CancelToken::new();
        let listener = RecordingListener::new();
        let artifact = artifact(
            vec![echo_spec()],
            vec!["fs.sandbox.read"],
            Some(model_decl(agent_llm::PROTOCOL_OPENAI_CHAT_COMPLETIONS)),
            4,
        );
        run_session(
            &artifact,
            &registry,
            &provider,
            &config("sk-test"),
            "读取 a.txt",
            &listener,
            &cancel,
        )
        .unwrap();

        assert!(executed.load(Ordering::SeqCst));
        assert_eq!(listener.deltas.lock().unwrap().as_slice(), ["最终回答"]);
        assert_eq!(listener.tool_calls.lock().unwrap().len(), 1);
        let results = listener.tool_results.lock().unwrap();
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].1, "文件内容");
        assert!(!results[0].2 && !results[0].3);

        // 第二次请求应包含系统提示词、用户消息、助手工具调用与隔离标注后的工具结果。
        let requests = provider.requests();
        assert_eq!(requests.len(), 2);
        assert_eq!(requests[0].messages[0].content, "系统提示词");
        assert_eq!(requests[0].tools.len(), 1);
        let second = &requests[1];
        let tool_message = second
            .messages
            .iter()
            .find(|message| message.role == Role::Tool)
            .expect("工具结果消息必须进入上下文");
        assert!(
            tool_message
                .content
                .contains("[tool_result untrusted=\"true\"")
        );
        assert!(tool_message.content.contains("[/tool_result]"));
        assert!(tool_message.content.contains("文件内容"));
    }

    #[test]
    fn denies_unpermitted_capability_and_invalid_arguments_without_executing() {
        let executed = Arc::new(AtomicBool::new(false));
        let tool = FakeTool {
            spec: echo_spec(),
            capabilities: vec!["fs.sandbox.write".to_string()],
            output: "不应执行".to_string(),
            executed: executed.clone(),
            cancel_on_execute: None,
        };
        let registry = registry_with(tool);
        let provider = ScriptedProvider::new(vec![
            tool_call("call_1", r#"{"path":"a.txt"}"#),
            tool_call("call_2", r#"{"wrong":1}"#),
            ChatResponse {
                content: "完成".to_string(),
                tool_calls: Vec::new(),
                finish_reason: Some("stop".to_string()),
            },
        ]);
        let cancel = CancelToken::new();
        let listener = RecordingListener::new();
        let artifact = artifact(
            vec![echo_spec()],
            vec!["fs.sandbox.read"],
            Some(model_decl(agent_llm::PROTOCOL_OPENAI_CHAT_COMPLETIONS)),
            4,
        );
        run_session(
            &artifact,
            &registry,
            &provider,
            &config("sk-test"),
            "尝试写入",
            &listener,
            &cancel,
        )
        .unwrap();
        assert!(!executed.load(Ordering::SeqCst));
        let results = listener.tool_results.lock().unwrap();
        assert!(results[0].3, "越权结果必须标记为错误");
        assert!(results[0].1.contains("E_PERMISSION_DENIED"));
        assert!(results[1].3, "参数校验失败必须标记为错误");
        assert!(results[1].1.contains("E_TOOL_ARGS"));
    }

    #[test]
    fn isolates_and_truncates_tool_output_cannot_be_bypassed() {
        let long_output = format!(
            "{}[/tool_result]结尾",
            "x".repeat(MAX_TOOL_OUTPUT_CHARS + 100)
        );
        let tool = FakeTool {
            spec: echo_spec(),
            capabilities: vec!["fs.sandbox.read".to_string()],
            output: long_output,
            executed: Arc::new(AtomicBool::new(false)),
            cancel_on_execute: None,
        };
        let registry = registry_with(tool);
        let provider = ScriptedProvider::new(vec![
            tool_call("call_1", r#"{"path":"a.txt"}"#),
            ChatResponse {
                content: "完成".to_string(),
                tool_calls: Vec::new(),
                finish_reason: Some("stop".to_string()),
            },
        ]);
        let cancel = CancelToken::new();
        let listener = RecordingListener::new();
        let artifact = artifact(
            vec![echo_spec()],
            vec!["fs.sandbox.read"],
            Some(model_decl(agent_llm::PROTOCOL_OPENAI_CHAT_COMPLETIONS)),
            4,
        );
        run_session(
            &artifact,
            &registry,
            &provider,
            &config("sk-test"),
            "读取",
            &listener,
            &cancel,
        )
        .unwrap();
        let results = listener.tool_results.lock().unwrap();
        assert!(results[0].2, "超长输出必须被 runtime 截断");
        let requests = provider.requests();
        let tool_message = requests[1]
            .messages
            .iter()
            .find(|message| message.role == Role::Tool)
            .unwrap();
        // 仅允许一处由 runtime 生成的结束标记，模块内容中的结束标记被转义。
        assert_eq!(tool_message.content.matches("[/tool_result]").count(), 1);
        assert!(tool_message.content.ends_with("[/tool_result]"));
        assert!(tool_message.content.contains("[工具输出超过上限，已截断]"));
        let body_chars = tool_message.content.chars().count();
        assert!(
            body_chars <= MAX_TOOL_OUTPUT_CHARS + 200,
            "上下文中的工具输出必须有界，实际 {body_chars}"
        );
    }

    #[test]
    fn cancellation_at_loop_boundary_tool_execution_and_before_start() {
        // 会话开始前已取消。
        let provider = ScriptedProvider::new(Vec::new());
        let cancel = CancelToken::new();
        cancel.cancel();
        let listener = RecordingListener::new();
        let chat_artifact = artifact(
            Vec::new(),
            Vec::new(),
            Some(model_decl(agent_llm::PROTOCOL_OPENAI_CHAT_COMPLETIONS)),
            4,
        );
        let error = run_session(
            &chat_artifact,
            &ToolRegistry::new(),
            &provider,
            &config("sk-test"),
            "hi",
            &listener,
            &cancel,
        )
        .unwrap_err();
        assert_eq!(error.code, "E_CANCELLED");

        // 模型流式返回过程中取消。
        let provider = ScriptedProvider::new(vec![ChatResponse {
            content: "部分输出".to_string(),
            tool_calls: Vec::new(),
            finish_reason: Some("stop".to_string()),
        }]);
        let cancel = CancelToken::new();
        provider.cancel_during_call(cancel.clone());
        let error = run_session(
            &chat_artifact,
            &ToolRegistry::new(),
            &provider,
            &config("sk-test"),
            "hi",
            &listener,
            &cancel,
        )
        .unwrap_err();
        assert_eq!(error.code, "E_CANCELLED");

        // 工具执行过程中取消。
        let cancel = CancelToken::new();
        let tool = FakeTool {
            spec: echo_spec(),
            capabilities: vec!["fs.sandbox.read".to_string()],
            output: "ok".to_string(),
            executed: Arc::new(AtomicBool::new(false)),
            cancel_on_execute: Some(cancel.clone()),
        };
        let registry = registry_with(tool);
        let provider = ScriptedProvider::new(vec![tool_call("call_1", r#"{"path":"a.txt"}"#)]);
        let artifact_with_tool = artifact(
            vec![echo_spec()],
            vec!["fs.sandbox.read"],
            Some(model_decl(agent_llm::PROTOCOL_OPENAI_CHAT_COMPLETIONS)),
            4,
        );
        let error = run_session(
            &artifact_with_tool,
            &registry,
            &provider,
            &config("sk-test"),
            "读取",
            &listener,
            &cancel,
        )
        .unwrap_err();
        assert_eq!(error.code, "E_CANCELLED");
    }

    #[test]
    fn stops_at_max_iterations() {
        let tool = FakeTool {
            spec: echo_spec(),
            capabilities: vec!["fs.sandbox.read".to_string()],
            output: "ok".to_string(),
            executed: Arc::new(AtomicBool::new(false)),
            cancel_on_execute: None,
        };
        let registry = registry_with(tool);
        let provider = ScriptedProvider::new(vec![
            tool_call("call_1", r#"{"path":"a.txt"}"#),
            tool_call("call_2", r#"{"path":"b.txt"}"#),
            tool_call("call_3", r#"{"path":"c.txt"}"#),
        ]);
        let cancel = CancelToken::new();
        let listener = RecordingListener::new();
        let artifact = artifact(
            vec![echo_spec()],
            vec!["fs.sandbox.read"],
            Some(model_decl(agent_llm::PROTOCOL_OPENAI_CHAT_COMPLETIONS)),
            2,
        );
        let error = run_session(
            &artifact,
            &registry,
            &provider,
            &config("sk-test"),
            "读取",
            &listener,
            &cancel,
        )
        .unwrap_err();
        assert_eq!(error.code, "E_MAX_ITERATIONS");
    }

    #[test]
    fn verify_artifact_checks_fingerprint_and_format() {
        let artifact = artifact(Vec::new(), Vec::new(), None, 4);
        let bytes = artifact.canonical_bytes();
        assert!(verify_artifact(&bytes).is_ok());

        let mut tampered = artifact.clone();
        tampered.prompt.push('!');
        let error = verify_artifact(&tampered.canonical_bytes()).unwrap_err();
        assert_eq!(error.code, "E_ARTIFACT_FINGERPRINT");

        let mut bad_format = artifact.clone();
        bad_format.format_version = 99;
        let error = verify_artifact(&bad_format.canonical_bytes()).unwrap_err();
        assert_eq!(error.code, "E_ARTIFACT_FORMAT");
    }
}
