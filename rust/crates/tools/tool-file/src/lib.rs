//! 沙箱只读文件工具模块：清单声明 + 工具处理器 + 能力推导函数。

use agent_core::Json;
use agent_core::manifest::ToolSpec;
use agent_core::tool::{ToolContext, ToolError, ToolHandler, ToolOutput};
use std::io::Read;
use std::path::{Component, Path};
use std::sync::Arc;

/// 编译期内嵌清单：与构建脚本扫描的磁盘文件同源。
pub const MANIFEST_TOML: &str = include_str!("../module.toml");

/// 单文件读取上限（模块自身的安全边界；超限输出截断由 runtime 统一施加）。
pub const MAX_FILE_BYTES: u64 = 512 * 1024;

pub const READ_CAPABILITY: &str = "fs.sandbox.read";
pub const READ_FILE_TOOL_NAME: &str = "read_file";

fn read_file_spec() -> ToolSpec {
    ToolSpec {
        name: READ_FILE_TOOL_NAME.to_string(),
        description: "读取沙箱根目录内指定相对路径的文本文件（UTF-8），返回文件内容。".to_string(),
        parameters: Json::obj([
            ("type", Json::str("object")),
            (
                "properties",
                Json::obj([(
                    "path",
                    Json::obj([
                        ("type", Json::str("string")),
                        (
                            "description",
                            Json::str("相对于沙箱根目录的文件路径，不能包含 .. 或使用绝对路径"),
                        ),
                    ]),
                )]),
            ),
            ("required", Json::Array(vec![Json::str("path")])),
            ("additionalProperties", Json::Bool(false)),
        ]),
    }
}

pub struct ReadFileTool {
    spec: ToolSpec,
}

impl Default for ReadFileTool {
    fn default() -> Self {
        Self::new()
    }
}

impl ReadFileTool {
    pub fn new() -> Self {
        Self {
            spec: read_file_spec(),
        }
    }
}

impl ToolHandler for ReadFileTool {
    fn spec(&self) -> &ToolSpec {
        &self.spec
    }

    fn capabilities(&self, args: &Json) -> Result<Vec<String>, ToolError> {
        let path = args
            .get("path")
            .and_then(Json::as_str)
            .ok_or_else(|| ToolError::InvalidArguments("缺少字符串参数 path".to_string()))?;
        if path.trim().is_empty() {
            return Err(ToolError::InvalidArguments(
                "参数 path 不能为空".to_string(),
            ));
        }
        Ok(vec![READ_CAPABILITY.to_string()])
    }

    fn execute(&self, args: &Json, ctx: &ToolContext<'_>) -> Result<ToolOutput, ToolError> {
        if ctx.cancel.is_cancelled() {
            return Err(ToolError::Cancelled);
        }
        let relative_path = args
            .get("path")
            .and_then(Json::as_str)
            .ok_or_else(|| ToolError::InvalidArguments("缺少字符串参数 path".to_string()))?;
        let sandbox_root = ctx
            .sandbox_root
            .ok_or_else(|| ToolError::Io("运行时未配置沙箱根目录".to_string()))?;
        let relative = Path::new(relative_path);
        if relative_path.trim().is_empty()
            || relative.is_absolute()
            || relative.components().any(|component| {
                matches!(
                    component,
                    Component::ParentDir | Component::RootDir | Component::Prefix(_)
                )
            })
        {
            return Err(ToolError::PermissionDenied(format!(
                "路径越出沙箱：{relative_path}"
            )));
        }

        let canonical_root = sandbox_root
            .canonicalize()
            .map_err(|error| ToolError::Io(format!("沙箱根目录不可用：{error}")))?;
        let target = canonical_root.join(relative);
        let canonical_target = target
            .canonicalize()
            .map_err(|error| ToolError::Io(format!("无法访问 {relative_path}：{error}")))?;
        if !canonical_target.starts_with(&canonical_root) {
            return Err(ToolError::PermissionDenied(format!(
                "路径越出沙箱：{relative_path}"
            )));
        }
        let metadata = std::fs::metadata(&canonical_target)
            .map_err(|error| ToolError::Io(format!("无法读取文件信息：{error}")))?;
        if !metadata.is_file() {
            return Err(ToolError::Io(format!("目标不是常规文件：{relative_path}")));
        }
        if metadata.len() > MAX_FILE_BYTES {
            return Err(ToolError::Io(format!(
                "文件超过 {} 字节上限：{relative_path}",
                MAX_FILE_BYTES
            )));
        }
        let mut file = std::fs::File::open(&canonical_target)
            .map_err(|error| ToolError::Io(format!("无法打开文件：{error}")))?;
        let mut bytes = Vec::new();
        file.read_to_end(&mut bytes)
            .map_err(|error| ToolError::Io(format!("读取文件失败：{error}")))?;
        let content = String::from_utf8(bytes)
            .map_err(|_| ToolError::Io("文件不是合法的 UTF-8 文本".to_string()))?;
        Ok(ToolOutput { content })
    }
}

/// 模块对外提供的工具处理器集合。
pub fn tool_handlers() -> Vec<Arc<dyn ToolHandler>> {
    vec![Arc::new(ReadFileTool::new())]
}

/// 一致性校验辅助：返回清单声明的权限。
pub fn manifest_permissions() -> Vec<String> {
    vec![READ_CAPABILITY.to_string()]
}

#[cfg(test)]
mod tests {
    use super::*;
    use agent_core::CancelToken;
    use agent_core::capability::permissions_allow;
    use agent_core::manifest::parse_manifest;

    fn sandbox_root() -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "tool-file-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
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
        assert_eq!(manifest.permissions, super::manifest_permissions());
    }

    #[test]
    fn derived_capabilities_are_within_manifest_permissions() {
        let manifest = parse_manifest(super::MANIFEST_TOML).unwrap();
        let handler = ReadFileTool::new();
        let args = Json::obj([("path", Json::str("notes.txt"))]);
        let capabilities = handler.capabilities(&args).unwrap();
        assert!(!capabilities.is_empty());
        for capability in &capabilities {
            assert!(
                permissions_allow(&manifest.permissions, capability),
                "推导能力 {capability} 必须在清单权限内"
            );
        }
        assert!(!permissions_allow(
            &manifest.permissions,
            "fs.sandbox.write"
        ));
        assert!(!permissions_allow(
            &manifest.permissions,
            "net.domain:example.com"
        ));
        assert_eq!(capabilities, vec!["fs.sandbox.read".to_string()]);
    }

    #[test]
    fn reads_file_inside_sandbox_and_rejects_escape() {
        let root = sandbox_root();
        std::fs::write(root.join("notes.txt"), "hello sandbox").unwrap();
        let handler = ReadFileTool::new();
        let cancel = CancelToken::new();
        let ctx = ToolContext {
            sandbox_root: Some(&root),
            network: None,
            cancel: &cancel,
        };
        let output = handler
            .execute(&Json::obj([("path", Json::str("notes.txt"))]), &ctx)
            .unwrap();
        assert_eq!(output.content, "hello sandbox");

        for bad in ["../outside.txt", "/etc/passwd", "a/../../b"] {
            let error = handler
                .execute(&Json::obj([("path", Json::str(bad))]), &ctx)
                .unwrap_err();
            assert!(
                matches!(error, ToolError::PermissionDenied(_) | ToolError::Io(_)),
                "越界路径 {bad} 必须被拒绝，实际 {error:?}"
            );
        }
        let _ = std::fs::remove_dir_all(&root);
    }
}
