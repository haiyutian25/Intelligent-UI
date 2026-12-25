//! 受控网络执行器：对每一跳请求（含重定向后的目标）重新推导并校验能力。

use agent_core::capability::permissions_allow;
use agent_core::tool::{HttpRequest, HttpResponse, NetworkExecutor, ToolError};
use agent_core::{CancelToken, Json};
use std::io::Read;
use std::sync::Once;
use std::sync::mpsc;
use std::time::Duration;
use url::Url;

pub const MAX_REDIRECTS: usize = 5;
pub const MAX_BODY_BYTES: usize = 1024 * 1024;

pub struct ControlledNetworkExecutor {
    permissions: Vec<String>,
}

impl ControlledNetworkExecutor {
    pub fn new(permissions: &[String]) -> Self {
        Self {
            permissions: permissions.to_vec(),
        }
    }
}

#[allow(deprecated)]
fn ensure_crypto_provider() {
    static ONCE: Once = Once::new();
    ONCE.call_once(|| {
        let _ = rustls::crypto::ring::default_provider().install_default();
    });
}

impl NetworkExecutor for ControlledNetworkExecutor {
    fn fetch(
        &self,
        request: &HttpRequest,
        derive_capabilities: &dyn Fn(&Json) -> Result<Vec<String>, ToolError>,
        cancel: &CancelToken,
    ) -> Result<HttpResponse, ToolError> {
        ensure_crypto_provider();
        let mut method = request.method.to_ascii_uppercase();
        let mut url = request.url.clone();
        let mut headers = request.headers.clone();
        let mut body = request.body.clone();

        for hop in 0..=MAX_REDIRECTS {
            if cancel.is_cancelled() {
                return Err(ToolError::Cancelled);
            }
            // 每一跳都重新推导并校验能力（初始请求与重定向目标同样处理）。
            let hop_args = Json::obj([("url", Json::str(&url))]);
            let required = derive_capabilities(&hop_args)?;
            for capability in &required {
                if !permissions_allow(&self.permissions, capability) {
                    return Err(ToolError::PermissionDenied(format!(
                        "能力 {capability} 未被组合权限授予"
                    )));
                }
            }

            let parsed = Url::parse(&url)
                .map_err(|error| ToolError::InvalidArguments(format!("URL 解析失败：{error}")))?;
            if !matches!(parsed.scheme(), "http" | "https") {
                return Err(ToolError::InvalidArguments(format!(
                    "不支持的协议：{}",
                    parsed.scheme()
                )));
            }

            let agent: ureq::Agent = ureq::Agent::config_builder()
                .http_status_as_error(false)
                .max_redirects(0)
                .timeout_connect(Some(Duration::from_secs(15)))
                .timeout_recv_response(Some(Duration::from_secs(60)))
                .timeout_per_read(Some(Duration::from_secs(120)))
                .build()
                .into();

            let response = match method.as_str() {
                "GET" | "DELETE" | "HEAD" => {
                    let mut builder = match method.as_str() {
                        "GET" => agent.get(&url),
                        "DELETE" => agent.delete(&url),
                        _ => agent.head(&url),
                    };
                    for (name, value) in &headers {
                        builder = builder.header(name.as_str(), value.as_str());
                    }
                    builder
                        .call()
                        .map_err(|error| ToolError::Network(format!("网络请求失败：{error}")))?
                }
                "POST" | "PUT" => {
                    let mut builder = if method == "POST" {
                        agent.post(&url)
                    } else {
                        agent.put(&url)
                    };
                    for (name, value) in &headers {
                        builder = builder.header(name.as_str(), value.as_str());
                    }
                    let payload = body.clone().unwrap_or_default();
                    builder
                        .send(payload.as_bytes())
                        .map_err(|error| ToolError::Network(format!("网络请求失败：{error}")))?
                }
                other => {
                    return Err(ToolError::Unsupported(format!(
                        "受控网络执行器不支持的方法：{other}"
                    )));
                }
            };

            let status = response.status().as_u16();
            let response_headers: Vec<(String, String)> = response
                .headers()
                .iter()
                .map(|(name, value)| {
                    (
                        name.as_str().to_string(),
                        value.to_str().unwrap_or_default().to_string(),
                    )
                })
                .collect();

            if matches!(status, 301 | 302 | 303 | 307 | 308) {
                let location = response_headers
                    .iter()
                    .find(|(name, _)| name.eq_ignore_ascii_case("location"))
                    .map(|(_, value)| String::from(value.as_str()));
                if let Some(location) = location {
                    if hop == MAX_REDIRECTS {
                        return Err(ToolError::Network(format!(
                            "重定向次数超过上限 {MAX_REDIRECTS}"
                        )));
                    }
                    let next = parsed
                        .join(&location)
                        .map_err(|error| ToolError::Network(format!("重定向地址非法：{error}")))?;
                    if status == 303 || ((status == 301 || status == 302) && method == "POST") {
                        method = "GET".to_string();
                        body = None;
                    }
                    let next_host = next.host_str().unwrap_or_default().to_string();
                    let current_host = parsed.host_str().unwrap_or_default().to_string();
                    if !next_host.eq_ignore_ascii_case(&current_host) {
                        headers.retain(|(name, _)| !name.eq_ignore_ascii_case("authorization"));
                    }
                    url = next.to_string();
                    continue;
                }
            }

            let bytes = read_body_with_cancel(response.into_body(), cancel)?;
            return Ok(HttpResponse {
                status,
                headers: response_headers,
                body: String::from_utf8_lossy(&bytes).into_owned(),
            });
        }

        Err(ToolError::Network("重定向次数过多".to_string()))
    }
}

fn read_body_with_cancel(body: ureq::Body, cancel: &CancelToken) -> Result<Vec<u8>, ToolError> {
    let (sender, receiver) = mpsc::channel::<Result<Vec<u8>, String>>();
    std::thread::spawn(move || {
        let mut reader = body.into_reader();
        let mut bytes = Vec::new();
        let mut buffer = [0u8; 8192];
        let result = loop {
            if bytes.len() >= MAX_BODY_BYTES {
                bytes.truncate(MAX_BODY_BYTES);
                break Ok(bytes);
            }
            match reader.read(&mut buffer) {
                Ok(0) => break Ok(bytes),
                Ok(count) => bytes.extend_from_slice(&buffer[..count]),
                Err(error) => break Err(format!("读取响应失败：{error}")),
            }
        };
        let _ = sender.send(result);
    });
    loop {
        if cancel.is_cancelled() {
            return Err(ToolError::Cancelled);
        }
        match receiver.recv_timeout(Duration::from_millis(100)) {
            Ok(Ok(bytes)) => return Ok(bytes),
            Ok(Err(message)) => return Err(ToolError::Network(message)),
            Err(mpsc::RecvTimeoutError::Timeout) => continue,
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                return Err(ToolError::Network("读取响应时连接中断".to_string()));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::net::TcpListener;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicBool, Ordering};

    fn spawn_http_server(
        responses: Vec<String>,
        stop: Arc<AtomicBool>,
    ) -> (u16, std::thread::JoinHandle<()>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        listener.set_nonblocking(true).unwrap();
        let handle = std::thread::spawn(move || {
            let mut index = 0usize;
            while !stop.load(Ordering::SeqCst) {
                match listener.accept() {
                    Ok((mut stream, _)) => {
                        let mut buffer = [0u8; 8192];
                        let _ = stream.read(&mut buffer);
                        let response = responses
                            .get(index.min(responses.len().saturating_sub(1)))
                            .cloned()
                            .unwrap_or_default();
                        index += 1;
                        let _ = stream.write_all(response.as_bytes());
                        let _ = stream.flush();
                    }
                    Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                        std::thread::sleep(Duration::from_millis(20));
                    }
                    Err(_) => break,
                }
            }
        });
        (port, handle)
    }

    fn simple_response(body: &str) -> String {
        format!("HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\n{body}")
    }

    fn derive_net_caps(args: &Json) -> Result<Vec<String>, ToolError> {
        let url = args.get("url").and_then(Json::as_str).unwrap();
        let parsed = Url::parse(url).unwrap();
        Ok(vec![format!(
            "net.domain:{}",
            parsed.host_str().unwrap_or_default().to_ascii_lowercase()
        )])
    }

    fn request(url: &str) -> HttpRequest {
        HttpRequest {
            method: "GET".to_string(),
            url: url.to_string(),
            headers: Vec::new(),
            body: None,
        }
    }

    #[test]
    fn allows_granted_domain_and_blocks_ungranted() {
        let stop = Arc::new(AtomicBool::new(false));
        let (port, handle) = spawn_http_server(vec![simple_response("hello")], stop.clone());
        let executor = ControlledNetworkExecutor::new(&["net.domain:127.0.0.1".to_string()]);
        let cancel = CancelToken::new();
        let result = executor
            .fetch(
                &request(&format!("http://127.0.0.1:{port}/")),
                &derive_net_caps,
                &cancel,
            )
            .unwrap();
        assert_eq!(result.status, 200);
        assert_eq!(result.body, "hello");

        let executor_denied =
            ControlledNetworkExecutor::new(&["net.domain:example.com".to_string()]);
        let error = executor_denied
            .fetch(
                &request(&format!("http://127.0.0.1:{port}/")),
                &derive_net_caps,
                &cancel,
            )
            .unwrap_err();
        assert!(matches!(error, ToolError::PermissionDenied(_)));
        stop.store(true, Ordering::SeqCst);
        handle.join().unwrap();
    }

    #[test]
    fn re_checks_capability_on_redirect_target() {
        let stop = Arc::new(AtomicBool::new(false));
        let redirect_target = "http://127.0.0.2:9/secret";
        let responses = vec![format!(
            "HTTP/1.1 302 Found\r\nLocation: {redirect_target}\r\nConnection: close\r\n\r\n"
        )];
        let (port, handle) = spawn_http_server(responses, stop.clone());
        // 仅授予初始主机 127.0.0.1，重定向目标 127.0.0.2 需要重新校验并应被拒绝。
        let executor = ControlledNetworkExecutor::new(&["net.domain:127.0.0.1".to_string()]);
        let cancel = CancelToken::new();
        let error = executor
            .fetch(
                &request(&format!("http://127.0.0.1:{port}/")),
                &derive_net_caps,
                &cancel,
            )
            .unwrap_err();
        assert!(
            matches!(error, ToolError::PermissionDenied(_)),
            "重定向越权必须被二次校验拒绝，实际：{error:?}"
        );
        stop.store(true, Ordering::SeqCst);
        handle.join().unwrap();
    }

    #[test]
    fn cancels_in_flight_body_read() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut buffer = [0u8; 4096];
            let _ = stream.read(&mut buffer);
            let _ = stream.write_all(
                b"HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\npartial",
            );
            let _ = stream.flush();
            std::thread::sleep(Duration::from_secs(3));
        });
        let executor = Arc::new(ControlledNetworkExecutor::new(&[
            "net.domain:127.0.0.1".to_string()
        ]));
        let cancel = CancelToken::new();
        let cancel_for_thread = cancel.clone();
        let executor_for_thread = executor.clone();
        let started = std::time::Instant::now();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(150));
            cancel_for_thread.cancel();
        });
        let result = executor_for_thread.fetch(
            &request(&format!("http://127.0.0.1:{port}/slow")),
            &derive_net_caps,
            &cancel,
        );
        assert!(matches!(result, Err(ToolError::Cancelled)));
        assert!(started.elapsed() < Duration::from_secs(2));
        drop(server);
    }
}
