//! 模型协议实现与供应商无关接入层：目前实现 OpenAI 兼容 Chat Completions 协议。

use agent_core::{CancelToken, Json, ToolCall, ToolSpec};
use std::fmt;
use std::io::{BufRead, BufReader, Read};
use std::sync::Once;
use std::sync::mpsc;
use std::time::Duration;

/// 当前支持的协议类型集合；新增协议族属 agent-llm 核心变更。
pub const PROTOCOL_OPENAI_CHAT_COMPLETIONS: &str = "openai-chat-completions";

pub fn supported_protocols() -> &'static [&'static str] {
    &[PROTOCOL_OPENAI_CHAT_COMPLETIONS]
}

pub fn is_protocol_supported(protocol: &str) -> bool {
    supported_protocols().contains(&protocol)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Role {
    System,
    User,
    Assistant,
    Tool,
}

impl Role {
    pub fn as_str(self) -> &'static str {
        match self {
            Role::System => "system",
            Role::User => "user",
            Role::Assistant => "assistant",
            Role::Tool => "tool",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChatMessage {
    pub role: Role,
    pub content: String,
    pub tool_calls: Vec<ToolCall>,
    pub tool_call_id: Option<String>,
}

impl ChatMessage {
    pub fn text(role: Role, content: impl Into<String>) -> Self {
        Self {
            role,
            content: content.into(),
            tool_calls: Vec::new(),
            tool_call_id: None,
        }
    }

    pub fn assistant_with_tool_calls(
        content: impl Into<String>,
        tool_calls: Vec<ToolCall>,
    ) -> Self {
        Self {
            role: Role::Assistant,
            content: content.into(),
            tool_calls,
            tool_call_id: None,
        }
    }

    pub fn tool_result(tool_call_id: impl Into<String>, content: impl Into<String>) -> Self {
        Self {
            role: Role::Tool,
            content: content.into(),
            tool_calls: Vec::new(),
            tool_call_id: Some(tool_call_id.into()),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChatRequest {
    pub endpoint: String,
    pub api_key: String,
    pub model: String,
    pub messages: Vec<ChatMessage>,
    pub tools: Vec<ToolSpec>,
    pub stream: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChatResponse {
    pub content: String,
    pub tool_calls: Vec<ToolCall>,
    pub finish_reason: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ModelError {
    Cancelled,
    Config(String),
    Http(String),
    Protocol(String),
}

impl ModelError {
    pub fn code(&self) -> &'static str {
        match self {
            ModelError::Cancelled => "E_CANCELLED",
            ModelError::Config(_) => "E_MODEL_CONFIG",
            ModelError::Http(_) => "E_MODEL_UNAVAILABLE",
            ModelError::Protocol(_) => "E_MODEL_PROTOCOL",
        }
    }
}

impl fmt::Display for ModelError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ModelError::Cancelled => f.write_str("模型请求已取消"),
            ModelError::Config(message) => write!(f, "模型配置不完整：{message}"),
            ModelError::Http(message) => f.write_str(message),
            ModelError::Protocol(message) => write!(f, "模型协议错误：{message}"),
        }
    }
}

impl std::error::Error for ModelError {}

/// 供应商无关的模型接入接口。
pub trait ModelProvider: Send + Sync {
    /// 发起一次补全；流式文本通过 `on_delta` 增量回调。
    fn complete(
        &self,
        request: &ChatRequest,
        cancel: &CancelToken,
        on_delta: &mut dyn FnMut(&str),
    ) -> Result<ChatResponse, ModelError>;
}

#[allow(deprecated)]
fn ensure_crypto_provider() {
    static ONCE: Once = Once::new();
    ONCE.call_once(|| {
        let _ = rustls::crypto::ring::default_provider().install_default();
    });
}

/// OpenAI 兼容 Chat Completions 协议实现。
#[derive(Debug, Default, Clone, Copy)]
pub struct OpenAiCompatProvider;

impl OpenAiCompatProvider {
    pub fn new() -> Self {
        ensure_crypto_provider();
        Self
    }
}

impl ModelProvider for OpenAiCompatProvider {
    fn complete(
        &self,
        request: &ChatRequest,
        cancel: &CancelToken,
        on_delta: &mut dyn FnMut(&str),
    ) -> Result<ChatResponse, ModelError> {
        ensure_crypto_provider();
        if cancel.is_cancelled() {
            return Err(ModelError::Cancelled);
        }
        if request.endpoint.trim().is_empty() {
            return Err(ModelError::Config("模型端点未配置".to_string()));
        }
        if request.api_key.trim().is_empty() {
            return Err(ModelError::Config("模型凭据（API Key）未配置".to_string()));
        }
        if request.model.trim().is_empty() {
            return Err(ModelError::Config("模型名未配置".to_string()));
        }

        let agent: ureq::Agent = ureq::Agent::config_builder()
            .http_status_as_error(false)
            .max_redirects(0)
            .timeout_connect(Some(Duration::from_secs(20)))
            .timeout_recv_response(Some(Duration::from_secs(90)))
            .timeout_per_read(Some(Duration::from_secs(120)))
            .build()
            .into();

        let body_text = build_request_json(request).canonical_string();
        let accept = if request.stream {
            "text/event-stream"
        } else {
            "application/json"
        };
        let response = agent
            .post(&request.endpoint)
            .header("Authorization", &format!("Bearer {}", request.api_key))
            .header("Content-Type", "application/json")
            .header("Accept", accept)
            .send(body_text.as_bytes())
            .map_err(|error| ModelError::Http(format!("模型请求失败：{error}")))?;

        let status = response.status().as_u16();
        let is_event_stream = response
            .headers()
            .get("content-type")
            .and_then(|value| value.to_str().ok())
            .is_some_and(|value| value.to_ascii_lowercase().contains("text/event-stream"));

        if !(200..300).contains(&status) {
            let body = read_body_with_cancel(response.into_body(), cancel)?;
            let preview: String = body.chars().take(500).collect();
            return Err(ModelError::Http(format!(
                "模型接口返回 HTTP {status}：{preview}"
            )));
        }

        if request.stream && is_event_stream {
            parse_sse_stream(response.into_body(), cancel, on_delta)
        } else if request.stream && !is_event_stream {
            // 服务端忽略 stream 参数返回普通 JSON，仍按非流式解析。
            let body = read_body_with_cancel(response.into_body(), cancel)?;
            parse_completion_json(&body, on_delta)
        } else {
            let body = read_body_with_cancel(response.into_body(), cancel)?;
            parse_completion_json(&body, on_delta)
        }
    }
}

/// 构造 OpenAI 兼容的 Chat Completions 请求体（规范化 JSON）。
pub fn build_request_json(request: &ChatRequest) -> Json {
    let mut entries: Vec<(String, Json)> = vec![
        ("model".to_string(), Json::str(&request.model)),
        (
            "messages".to_string(),
            Json::Array(request.messages.iter().map(message_to_json).collect()),
        ),
        ("stream".to_string(), Json::Bool(request.stream)),
    ];
    if !request.tools.is_empty() {
        entries.push((
            "tools".to_string(),
            Json::Array(request.tools.iter().map(tool_to_json).collect()),
        ));
        entries.push(("tool_choice".to_string(), Json::str("auto")));
    }
    Json::Object(entries)
}

fn tool_to_json(tool: &ToolSpec) -> Json {
    Json::obj([
        ("type", Json::str("function")),
        (
            "function",
            Json::obj([
                ("name", Json::str(&tool.name)),
                ("description", Json::str(&tool.description)),
                ("parameters", tool.parameters.clone()),
            ]),
        ),
    ])
}

fn message_to_json(message: &ChatMessage) -> Json {
    let mut entries: Vec<(String, Json)> = vec![
        ("role".to_string(), Json::str(message.role.as_str())),
        ("content".to_string(), Json::str(&message.content)),
    ];
    if !message.tool_calls.is_empty() {
        entries.push((
            "tool_calls".to_string(),
            Json::Array(
                message
                    .tool_calls
                    .iter()
                    .map(|call| {
                        Json::obj([
                            ("id", Json::str(&call.id)),
                            ("type", Json::str("function")),
                            (
                                "function",
                                Json::obj([
                                    ("name", Json::str(&call.name)),
                                    ("arguments", Json::str(&call.arguments)),
                                ]),
                            ),
                        ])
                    })
                    .collect(),
            ),
        ));
    }
    if let Some(tool_call_id) = &message.tool_call_id {
        entries.push(("tool_call_id".to_string(), Json::str(tool_call_id)));
    }
    Json::Object(entries)
}

fn read_body_with_cancel(body: ureq::Body, cancel: &CancelToken) -> Result<String, ModelError> {
    let (sender, receiver) = mpsc::channel::<Result<String, String>>();
    std::thread::spawn(move || {
        let mut reader = body.into_reader();
        let mut bytes = Vec::new();
        let mut buffer = [0u8; 8192];
        let result = loop {
            match reader.read(&mut buffer) {
                Ok(0) => break Ok(String::from_utf8_lossy(&bytes).into_owned()),
                Ok(count) => bytes.extend_from_slice(&buffer[..count]),
                Err(error) => {
                    break Err(format!("读取响应失败：{error}"));
                }
            }
        };
        let _ = sender.send(result);
    });
    loop {
        if cancel.is_cancelled() {
            return Err(ModelError::Cancelled);
        }
        match receiver.recv_timeout(Duration::from_millis(100)) {
            Ok(Ok(text)) => return Ok(text),
            Ok(Err(message)) => return Err(ModelError::Http(message)),
            Err(mpsc::RecvTimeoutError::Timeout) => continue,
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                return Err(ModelError::Http("读取响应时连接中断".to_string()));
            }
        }
    }
}

fn parse_completion_json(
    body: &str,
    on_delta: &mut dyn FnMut(&str),
) -> Result<ChatResponse, ModelError> {
    let json = Json::parse(body)
        .map_err(|error| ModelError::Protocol(format!("响应不是合法 JSON：{error}")))?;
    if let Some(error) = json.get("error") {
        return Err(ModelError::Protocol(format!(
            "服务端返回错误：{}",
            error.canonical_string()
        )));
    }
    let choice = json
        .get("choices")
        .and_then(Json::as_array)
        .and_then(|choices| choices.first())
        .ok_or_else(|| ModelError::Protocol("响应缺少 choices".to_string()))?;
    let finish_reason = choice
        .get("finish_reason")
        .and_then(Json::as_str)
        .map(str::to_string);
    let message = choice
        .get("message")
        .ok_or_else(|| ModelError::Protocol("响应缺少 message".to_string()))?;
    let content = message
        .get("content")
        .and_then(Json::as_str)
        .unwrap_or_default()
        .to_string();
    if !content.is_empty() {
        on_delta(&content);
    }
    let tool_calls = parse_tool_calls(message.get("tool_calls"))?;
    Ok(ChatResponse {
        content,
        tool_calls,
        finish_reason,
    })
}

fn parse_tool_calls(value: Option<&Json>) -> Result<Vec<ToolCall>, ModelError> {
    let Some(value) = value else {
        return Ok(Vec::new());
    };
    if matches!(value, Json::Null) {
        return Ok(Vec::new());
    }
    let Some(items) = value.as_array() else {
        return Err(ModelError::Protocol("tool_calls 必须是数组".to_string()));
    };
    let mut calls = Vec::new();
    for (index, item) in items.iter().enumerate() {
        let id = item
            .get("id")
            .and_then(Json::as_str)
            .filter(|id| !id.is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| format!("call_{index}"));
        let function = item
            .get("function")
            .ok_or_else(|| ModelError::Protocol("tool_calls[] 缺少 function".to_string()))?;
        let name = function
            .get("name")
            .and_then(Json::as_str)
            .ok_or_else(|| ModelError::Protocol("tool_calls[].function 缺少 name".to_string()))?
            .to_string();
        let arguments = function
            .get("arguments")
            .and_then(Json::as_str)
            .unwrap_or_default()
            .to_string();
        calls.push(ToolCall {
            id,
            name,
            arguments,
        });
    }
    Ok(calls)
}

#[derive(Default)]
struct StreamAccumulator {
    content: String,
    tool_calls: Vec<PartialToolCall>,
    finish_reason: Option<String>,
}

struct PartialToolCall {
    index: usize,
    id: String,
    name: String,
    arguments: String,
}

impl StreamAccumulator {
    fn apply_chunk(
        &mut self,
        chunk: &Json,
        on_delta: &mut dyn FnMut(&str),
    ) -> Result<(), ModelError> {
        if let Some(error) = chunk.get("error") {
            return Err(ModelError::Protocol(format!(
                "流式响应返回错误：{}",
                error.canonical_string()
            )));
        }
        let Some(choices) = chunk.get("choices").and_then(Json::as_array) else {
            return Ok(());
        };
        let Some(choice) = choices.first() else {
            return Ok(());
        };
        if let Some(reason) = choice.get("finish_reason").and_then(Json::as_str) {
            self.finish_reason = Some(reason.to_string());
        }
        let Some(delta) = choice.get("delta") else {
            return Ok(());
        };
        if let Some(content) = delta.get("content").and_then(Json::as_str) {
            if !content.is_empty() {
                self.content.push_str(content);
                on_delta(content);
            }
        }
        if let Some(items) = delta.get("tool_calls").and_then(Json::as_array) {
            for (position, item) in items.iter().enumerate() {
                let index = item
                    .get("index")
                    .and_then(Json::as_i64)
                    .and_then(|value| usize::try_from(value).ok())
                    .unwrap_or(position);
                let slot_position =
                    match self.tool_calls.iter().position(|slot| slot.index == index) {
                        Some(found) => found,
                        None => {
                            self.tool_calls.push(PartialToolCall {
                                index,
                                id: String::new(),
                                name: String::new(),
                                arguments: String::new(),
                            });
                            self.tool_calls.len() - 1
                        }
                    };
                let slot = &mut self.tool_calls[slot_position];
                if let Some(id) = item.get("id").and_then(Json::as_str) {
                    if !id.is_empty() {
                        slot.id = id.to_string();
                    }
                }
                if let Some(function) = item.get("function") {
                    if let Some(name) = function.get("name").and_then(Json::as_str) {
                        slot.name.push_str(name);
                    }
                    if let Some(arguments) = function.get("arguments").and_then(Json::as_str) {
                        slot.arguments.push_str(arguments);
                    }
                }
            }
        }
        Ok(())
    }

    fn finish(self) -> ChatResponse {
        let mut slots = self.tool_calls;
        slots.sort_by_key(|slot| slot.index);
        let tool_calls = slots
            .into_iter()
            .filter(|slot| !slot.name.is_empty())
            .map(|slot| ToolCall {
                id: if slot.id.is_empty() {
                    format!("call_{}", slot.index)
                } else {
                    slot.id
                },
                name: slot.name,
                arguments: slot.arguments,
            })
            .collect();
        ChatResponse {
            content: self.content,
            tool_calls,
            finish_reason: self.finish_reason,
        }
    }
}

fn parse_sse_stream(
    body: ureq::Body,
    cancel: &CancelToken,
    on_delta: &mut dyn FnMut(&str),
) -> Result<ChatResponse, ModelError> {
    let (sender, receiver) = mpsc::channel::<Result<Option<String>, String>>();
    std::thread::spawn(move || {
        let reader = BufReader::new(body.into_reader());
        for line in reader.lines() {
            match line {
                Ok(text) => {
                    if sender.send(Ok(Some(text))).is_err() {
                        break;
                    }
                }
                Err(error) => {
                    let _ = sender.send(Err(format!("读取流式响应失败：{error}")));
                    break;
                }
            }
        }
        let _ = sender.send(Ok(None));
    });

    let mut accumulator = StreamAccumulator::default();
    loop {
        if cancel.is_cancelled() {
            return Err(ModelError::Cancelled);
        }
        match receiver.recv_timeout(Duration::from_millis(100)) {
            Ok(Ok(Some(line))) => {
                let trimmed = line.trim();
                if trimmed.is_empty() || trimmed.starts_with(':') {
                    continue;
                }
                let Some(data) = trimmed.strip_prefix("data:") else {
                    continue;
                };
                let data = data.trim();
                if data == "[DONE]" {
                    break;
                }
                if data.is_empty() {
                    continue;
                }
                let chunk = Json::parse(data).map_err(|error| {
                    ModelError::Protocol(format!("SSE 数据不是合法 JSON：{error}"))
                })?;
                accumulator.apply_chunk(&chunk, on_delta)?;
            }
            Ok(Ok(None)) => break,
            Ok(Err(message)) => return Err(ModelError::Http(message)),
            Err(mpsc::RecvTimeoutError::Timeout) => continue,
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                return Err(ModelError::Http("流式响应连接中断".to_string()));
            }
        }
    }
    Ok(accumulator.finish())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::net::TcpListener;

    fn sample_request(endpoint: String) -> ChatRequest {
        ChatRequest {
            endpoint,
            api_key: "sk-test".to_string(),
            model: "demo-model".to_string(),
            messages: vec![
                ChatMessage::text(Role::System, "系统提示"),
                ChatMessage::text(Role::User, "你好"),
            ],
            tools: vec![ToolSpec {
                name: "read_file".to_string(),
                description: "读取文件".to_string(),
                parameters: Json::parse(
                    r#"{"type":"object","properties":{"path":{"type":"string"}},"required":["path"]}"#,
                )
                .unwrap(),
            }],
            stream: true,
        }
    }

    #[test]
    fn request_json_contains_messages_tools_and_stream_flag() {
        let json = build_request_json(&sample_request("http://localhost/x".to_string()));
        assert_eq!(json.get("model").and_then(Json::as_str), Some("demo-model"));
        assert_eq!(json.get("stream").and_then(Json::as_bool), Some(true));
        assert_eq!(
            json.get("messages")
                .and_then(Json::as_array)
                .map(<[Json]>::len),
            Some(2)
        );
        let tools = json.get("tools").and_then(Json::as_array).unwrap();
        assert_eq!(
            tools[0]
                .get("function")
                .and_then(|function| function.get("name"))
                .and_then(Json::as_str),
            Some("read_file")
        );
    }

    #[test]
    fn accumulator_collects_text_and_tool_call_fragments() {
        let mut accumulator = StreamAccumulator::default();
        let mut deltas = Vec::new();
        let mut on_delta = |text: &str| deltas.push(text.to_string());
        let chunks = [
            r#"{"choices":[{"delta":{"content":"你"}}]}"#,
            r#"{"choices":[{"delta":{"content":"好"}}]}"#,
            r#"{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","type":"function","function":{"name":"read_file","arguments":"{\"path\":"}}]}}]}"#,
            r#"{"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\"a.txt\"}"}}]}}]}"#,
            r#"{"choices":[{"delta":{},"finish_reason":"tool_calls"}]}"#,
        ];
        for chunk in chunks {
            accumulator
                .apply_chunk(&Json::parse(chunk).unwrap(), &mut on_delta)
                .unwrap();
        }
        let response = accumulator.finish();
        assert_eq!(response.content, "你好");
        assert_eq!(deltas, vec!["你", "好"]);
        assert_eq!(response.finish_reason.as_deref(), Some("tool_calls"));
        assert_eq!(
            response.tool_calls,
            vec![ToolCall {
                id: "call_1".to_string(),
                name: "read_file".to_string(),
                arguments: r#"{"path":"a.txt"}"#.to_string(),
            }]
        );
    }

    #[test]
    fn streams_from_local_http_server_and_cancels() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let handle = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut buffer: Vec<u8> = Vec::new();
            let mut chunk = [0u8; 4096];
            let header_end;
            loop {
                let count = stream.read(&mut chunk).unwrap();
                if count == 0 {
                    return;
                }
                buffer.extend_from_slice(&chunk[..count]);
                if let Some(position) = buffer
                    .windows(4)
                    .position(|window| window == b"\r\n\r\n")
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
            let body = concat!(
                "data: {\"choices\":[{\"delta\":{\"content\":\"你\"}}]}\n\n",
                "data: {\"choices\":[{\"delta\":{\"content\":\"好\"}}]}\n\n",
                "data: [DONE]\n\n"
            );
            let response = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\n{body}"
            );
            let _ = stream.write_all(response.as_bytes());
            let _ = stream.flush();
        });
        let provider = OpenAiCompatProvider::new();
        let cancel = CancelToken::new();
        let (response, deltas) = {
            let mut deltas = Vec::new();
            let mut on_delta = |text: &str| deltas.push(text.to_string());
            let response = provider
                .complete(
                    &sample_request(format!("http://127.0.0.1:{port}/v1/chat/completions")),
                    &cancel,
                    &mut on_delta,
                )
                .unwrap();
            (response, deltas)
        };
        handle.join().unwrap();
        assert_eq!(response.content, "你好");
        assert_eq!(deltas, vec!["你", "好"]);
        assert!(response.tool_calls.is_empty());

        // 已取消的令牌立即返回 Cancelled。
        let cancel = CancelToken::new();
        cancel.cancel();
        let mut on_delta = |_text: &str| {};
        let error = provider
            .complete(
                &sample_request("http://127.0.0.1:1/x".to_string()),
                &cancel,
                &mut on_delta,
            )
            .unwrap_err();
        assert_eq!(error, ModelError::Cancelled);
    }

    #[test]
    fn parses_non_stream_completion_json() {
        let mut deltas = Vec::new();
        let mut on_delta = |text: &str| deltas.push(text.to_string());
        let response = parse_completion_json(
            r#"{"choices":[{"message":{"content":"最终回答","tool_calls":null},"finish_reason":"stop"}]}"#,
            &mut on_delta,
        )
        .unwrap();
        assert_eq!(response.content, "最终回答");
        assert_eq!(deltas, vec!["最终回答"]);
        assert_eq!(response.finish_reason.as_deref(), Some("stop"));
    }
}
