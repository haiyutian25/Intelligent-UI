package com.jasmine.feature.agent

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle

/**
 * Agent Feature 唯一公开的 UI 入口（slot）：由 `:app` 嵌入宿主页面，
 * 内部持有自己的 ViewModel、Agent Loop 与 NSH 聊天区域。
 */
@Composable
fun AgentSlot(modifier: Modifier = Modifier) {
    val viewModel: AgentViewModel = hiltViewModel()
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    AgentScreenContent(
        state = state,
        onSendMessage = { text -> viewModel.onEvent(AgentUiEvent.SendMessage(text)) },
        onUiAction = { blockId, action, payloadJson ->
            viewModel.onEvent(AgentUiEvent.UiActionInvoked(blockId, action, payloadJson))
        },
        modifier = modifier,
    )
}
