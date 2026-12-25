use crate::cancel::CancelToken;
use crate::json::Json;
use crate::manifest::ToolSpec;
use std::fmt;
use std::path::Path;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ToolCall {
    pub id: String,
    pub name: String,
    pub arguments: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ToolOutput {
    pub content: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ToolError {
    InvalidArguments(String),
    PermissionDenied(String),
    Io(String),
    Network(String),
    Cancelled,
    Unsupported(String),
    Other(String),
}

impl ToolError {
    pub fn code(&self) -> &'static str {
        match self {
            ToolError::InvalidArguments(_) => "E_TOOL_ARGS",
            ToolError::PermissionDenied(_) => "E_PERMISSION_DENIED",
            ToolError::Io(_) => "E_TOOL_IO",
            ToolError::Network(_) => "E_TOOL_NETWORK",
            ToolError::Cancelled => "E_CANCELLED",
            ToolError::Unsupported(_) => "E_TOOL_UNSUPPORTED",
            ToolError::Other(_) => "E_TOOL_ERROR",
        }
    }
}

impl fmt::Display for ToolError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ToolError::InvalidArguments(message) => write!(f, "参数非法：{message}"),
            ToolError::PermissionDenied(message) => write!(f, "权限不足：{message}"),
            ToolError::Io(message) => write!(f, "文件访问失败：{message}"),
            ToolError::Network(message) => write!(f, "网络请求失败：{message}"),
            ToolError::Cancelled => write!(f, "操作已取消"),
            ToolError::Unsupported(message) => write!(f, "不支持的能力：{message}"),
            ToolError::Other(message) => f.write_str(message),
        }
    }
}

impl std::error::Error for ToolError {}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HttpRequest {
    pub method: String,
    pub url: String,
    pub headers: Vec<(String, String)>,
    pub body: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HttpResponse {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: String,
}

/// 受控网络执行器：runtime 实现，对每次实际请求（含重定向目标）重新推导并校验能力。
pub trait NetworkExecutor: Send + Sync {
    /// `derive_capabilities` 接收单跳请求参数 `{"url": "..."}`，返回该跳所需能力。
    fn fetch(
        &self,
        request: &HttpRequest,
        derive_capabilities: &dyn Fn(&Json) -> Result<Vec<String>, ToolError>,
        cancel: &CancelToken,
    ) -> Result<HttpResponse, ToolError>;
}

/// 工具执行上下文：由 runtime 注入沙箱根目录、受控网络执行器与取消令牌。
pub struct ToolContext<'a> {
    pub sandbox_root: Option<&'a Path>,
    pub network: Option<&'a dyn NetworkExecutor>,
    pub cancel: &'a CancelToken,
}

/// 工具处理器接口：规格、能力推导与执行。
pub trait ToolHandler: Send + Sync {
    fn spec(&self) -> &ToolSpec;

    /// 由调用参数推导本次调用所需声明式能力。
    fn capabilities(&self, args: &Json) -> Result<Vec<String>, ToolError>;

    fn execute(&self, args: &Json, ctx: &ToolContext<'_>) -> Result<ToolOutput, ToolError>;
}
