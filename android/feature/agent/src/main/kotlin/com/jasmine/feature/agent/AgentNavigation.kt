package com.jasmine.feature.agent

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import java.io.File

/**
 * Agent Feature 唯一公开的聊天 UI 入口（slot）：由 `:app` 嵌入宿主页面，
 * 内部持有自己的 ViewModel、装配好的 Rust 运行时与 NSH 聊天区域。
 */
@Composable
fun AgentSlot(modifier: Modifier = Modifier) {
    val viewModel: AgentViewModel = hiltViewModel()
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val sandboxRoot = remember(context) {
        File(context.filesDir, "agent-sandbox").apply { mkdirs() }.absolutePath
    }
    AgentScreenContent(
        state = state,
        onSendMessage = { text -> viewModel.onEvent(AgentUiEvent.SendMessage(text, sandboxRoot)) },
        onCancelReply = { viewModel.onEvent(AgentUiEvent.CancelReply) },
        onUiAction = { blockId, action, payloadJson ->
            viewModel.onEvent(AgentUiEvent.UiActionInvoked(blockId, action, payloadJson))
        },
        modifier = modifier,
    )
}

/**
 * 装配预览入口（slot）：由 `:app` 注入到设置页菜单，作为全屏浮层展示，
 * 与现有设置页保持同一设计样式。
 */
@Composable
fun AgentPreviewSlot(
    modifier: Modifier = Modifier,
    onBack: () -> Unit = {},
) {
    AgentPreviewScreen(modifier = modifier, onBack = onBack)
}
