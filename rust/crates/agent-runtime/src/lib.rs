//! 运行时：消费 FFI 传入的同一份装配产物字节，驱动 ReAct 循环、工具调度、权限强制与取消。

pub mod net;
pub mod registry;
pub mod session;

pub use net::ControlledNetworkExecutor;
pub use registry::ToolRegistry;
pub use session::{
    MAX_TOOL_OUTPUT_CHARS, RuntimeConfig, RuntimeError, SessionListener, check_session_ready,
    isolate_tool_output, run_session, verify_artifact,
};
