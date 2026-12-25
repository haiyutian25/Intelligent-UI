//! 受控 HTTP GET 工具模块：清单声明 + 工具处理器 + 域名能力推导函数。

use agent_core::Json;
use agent_core::manifest::ToolSpec;
use agent_core::tool::{HttpRequest, ToolContext, ToolError, ToolHandler, ToolOutput};
use std::sync::Arc;

pub const MANIFEST_TOML: &str = include_str!("../module.toml");
pub const HTTP_GET_TOOL_NAME: &str = "http_get";
pub const MAX_RESPONSE_CHARS: usize = 200_000;

fn http_get_spec() -> ToolSpec {
    ToolSpec {
        name: HTTP_GET_TOOL_NAME.to_string(),
        description:
            "向指定 URL 发起 HTTP GET 请求，返回状态码与响应正文（正文超过 200000 字符时截断）。"
                .to_string(),
        parameters: Json::obj([
            ("type", Json::str("object")),
            (
                "properties",
                Json::obj([(
                    "url",
                    Json::obj([
                        ("type", Json::str("string")),
                        (
                            "description",
                            Json::str("以 http:// 或 https:// 开头的完整 URL"),
                        ),
                    ]),
                )]),
            ),
            ("required", Json::Array(vec![Json::str("url")])),
            ("additionalProperties", Json::Bool(false)),
        ]),
    }
}

/// 从 URL 提取 (scheme, host)，用于域名能力推导；拒绝用户信息与畸形 URL。
pub fn parse_url_host(url: &str) -> Result<(String, String), ToolError> {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return Err(ToolError::InvalidArguments("参数 url 不能为空".to_string()));
    }
    let Some((scheme, rest)) = trimmed.split_once("://") else {
        return Err(ToolError::InvalidArguments(
            "URL 缺少协议头（http:// 或 https://）".to_string(),
        ));
    };
    let scheme_lower = scheme.to_ascii_lowercase();
    if scheme_lower != "http" && scheme_lower != "https" {
        return Err(ToolError::InvalidArguments(format!(
            "不支持的 URL 协议：{scheme}"
        )));
    }
    if trimmed
        .chars()
        .any(|ch| ch.is_whitespace() || ch.is_control())
    {
        return Err(ToolError::InvalidArguments(
            "URL 不允许包含空白或控制字符".to_string(),
        ));
    }
    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    if authority.is_empty() {
        return Err(ToolError::InvalidArguments("URL 缺少主机名".to_string()));
    }
    if authority.contains('@') {
        return Err(ToolError::InvalidArguments(
            "URL 不允许包含用户信息（user@host）".to_string(),
        ));
    }
    let host = if let Some(stripped) = authority.strip_prefix('[') {
        let Some(end) = stripped.find(']') else {
            return Err(ToolError::InvalidArguments("IPv6 主机格式非法".to_string()));
        };
        stripped[..end].to_string()
    } else {
        authority.split(':').next().unwrap_or("").to_string()
    };
    if host.is_empty() {
        return Err(ToolError::InvalidArguments("URL 主机名为空".to_string()));
    }
    Ok((scheme_lower, host.to_ascii_lowercase()))
}

pub struct HttpGetTool {
    spec: ToolSpec,
}

impl Default for HttpGetTool {
    fn default() -> Self {
        Self::new()
    }
}

impl HttpGetTool {
    pub fn new() -> Self {
        Self {
            spec: http_get_spec(),
        }
    }
}

impl ToolHandler for HttpGetTool {
    fn spec(&self) -> &ToolSpec {
        &self.spec
    }

    fn capabilities(&self, args: &Json) -> Result<Vec<String>, ToolError> {
        let url = args
            .get("url")
            .and_then(Json::as_str)
            .ok_or_else(|| ToolError::InvalidArguments("缺少字符串参数 url".to_string()))?;
        let (_, host) = parse_url_host(url)?;
        Ok(vec![format!("net.domain:{host}")])
    }

    fn execute(&self, args: &Json, ctx: &ToolContext<'_>) -> Result<ToolOutput, ToolError> {
        if ctx.cancel.is_cancelled() {
            return Err(ToolError::Cancelled);
        }
        let url = args
            .get("url")
            .and_then(Json::as_str)
            .ok_or_else(|| ToolError::InvalidArguments("缺少字符串参数 url".to_string()))?;
        parse_url_host(url)?;
        let network = ctx
            .network
            .ok_or_else(|| ToolError::Unsupported("运行时未提供受控网络执行器".to_string()))?;
        let request = HttpRequest {
            method: "GET".to_string(),
            url: url.to_string(),
            headers: vec![(
                "Accept".to_string(),
                "text/plain, text/html, application/json;q=0.9, */*;q=0.5".to_string(),
            )],
            body: None,
        };
        let response = network.fetch(
            &request,
            &|hop_args| self.capabilities(hop_args),
            ctx.cancel,
        )?;
        let body = truncate_chars(&response.body, MAX_RESPONSE_CHARS);
        let content = if response.body.chars().count() > MAX_RESPONSE_CHARS {
            format!(
                "HTTP {}\n{body}\n（响应正文已截断至 {MAX_RESPONSE_CHARS} 字符）",
                response.status
            )
        } else {
            format!("HTTP {}\n{body}", response.status)
        };
        Ok(ToolOutput { content })
    }
}

fn truncate_chars(text: &str, max_chars: usize) -> String {
    text.chars().take(max_chars).collect()
}

pub fn tool_handlers() -> Vec<Arc<dyn ToolHandler>> {
    vec![Arc::new(HttpGetTool::new())]
}

#[cfg(test)]
mod tests {
    use super::*;
    use agent_core::CancelToken;
    use agent_core::capability::permissions_allow;
    use agent_core::manifest::parse_manifest;
    use agent_core::tool::{HttpResponse, NetworkExecutor};

    struct RecordingExecutor;

    impl NetworkExecutor for RecordingExecutor {
        fn fetch(
            &self,
            request: &HttpRequest,
            derive_capabilities: &dyn Fn(&Json) -> Result<Vec<String>, ToolError>,
            _cancel: &CancelToken,
        ) -> Result<HttpResponse, ToolError> {
            let capabilities = derive_capabilities(&Json::obj([("url", Json::str(&request.url))]))?;
            assert_eq!(capabilities, vec!["net.domain:example.com".to_string()]);
            Ok(HttpResponse {
                status: 200,
                headers: Vec::new(),
                body: "ok".to_string(),
            })
        }
    }

    #[test]
    fn handler_matches_manifest() {
        let manifest = parse_manifest(super::MANIFEST_TOML).expect("模块清单必须合法");
        assert_eq!(manifest.id, env!("CARGO_PKG_NAME"));
        assert_eq!(manifest.version, env!("CARGO_PKG_VERSION"));
        let handlers = tool_handlers();
        assert_eq!(manifest.tools.len(), handlers.len());
        for declared in &manifest.tools {
            let handler = handlers
                .iter()
                .find(|handler| handler.spec().name == declared.name)
                .expect("清单声明的工具必须有对应处理器");
            assert_eq!(handler.spec(), declared);
        }
        assert!(
            !manifest
                .dependencies
                .iter()
                .any(|dep| dep.id == "tool-file")
        );
    }

    #[test]
    fn derives_domain_capability_from_url() {
        let manifest = parse_manifest(super::MANIFEST_TOML).unwrap();
        let handler = HttpGetTool::new();
        for (url, expected) in [
            ("https://Example.COM/path?q=1", "net.domain:example.com"),
            ("http://example.com:8080/x", "net.domain:example.com"),
            ("https://example.com", "net.domain:example.com"),
        ] {
            let capabilities = handler
                .capabilities(&Json::obj([("url", Json::str(url))]))
                .unwrap();
            assert_eq!(capabilities, vec![expected.to_string()]);
            assert!(permissions_allow(&manifest.permissions, &capabilities[0]));
        }
        for bad in [
            "file:///etc/passwd",
            "example.com",
            "https://user@example.com/x",
        ] {
            assert!(
                handler
                    .capabilities(&Json::obj([("url", Json::str(bad))]))
                    .is_err(),
                "非法 URL {bad} 必须被拒绝"
            );
        }
    }

    #[test]
    fn executes_through_controlled_executor() {
        let handler = HttpGetTool::new();
        let cancel = CancelToken::new();
        let executor = RecordingExecutor;
        let ctx = ToolContext {
            sandbox_root: None,
            network: Some(&executor),
            cancel: &cancel,
        };
        let output = handler
            .execute(
                &Json::obj([("url", Json::str("https://example.com/data"))]),
                &ctx,
            )
            .unwrap();
        assert_eq!(output.content, "HTTP 200\nok");
    }
}
