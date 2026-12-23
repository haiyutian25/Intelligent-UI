package com.jasmine.feature.agent

import androidx.annotation.MainThread
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.jasmine.core.common.AppResult
import com.jasmine.domain.repository.ProviderSettingsRepository
import com.jasmine.domain.repository.UiPreferencesRepository
import com.jasmine.feature.agent.chat.ChatMessage
import com.jasmine.feature.agent.chat.ChatRole
import com.jasmine.feature.agent.chat.toAgentHistory
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.concurrent.atomic.AtomicLong
import javax.inject.Inject

/**
 * Agent Feature 的 ViewModel：只做事件协调与状态映射，
 * Agent Loop 调用与供应商配置读取分别来自 [AgentLoop] / [ProviderSettingsRepository]。
 */
@HiltViewModel
internal class AgentViewModel @Inject constructor(
    private val providerSettingsRepository: ProviderSettingsRepository,
    private val uiPreferencesRepository: UiPreferencesRepository,
    private val agentLoop: AgentLoop,
) : ViewModel() {
    private val _uiState = MutableStateFlow(AgentUiState())
    val uiState: StateFlow<AgentUiState> = _uiState.asStateFlow()

    private val chatIds = AtomicLong(2L)

    init {
        viewModelScope.launch {
            uiPreferencesRepository.appTheme.collect { theme ->
                dispatch(AgentMutation.AppThemeLoaded(theme))
            }
        }
    }

    @MainThread
    fun onEvent(event: AgentUiEvent) {
        when (event) {
            is AgentUiEvent.SendMessage -> sendMessage(event.text)
            is AgentUiEvent.UiActionInvoked -> addActionMessage(event)
        }
    }

    private fun sendMessage(raw: String) {
        val text = raw.trim()
        val state = uiState.value
        if (text.isBlank() || state.busy) return
        val userMessage = ChatMessage(id = chatIds.getAndIncrement(), role = ChatRole.USER, text = text)
        dispatch(AgentMutation.ChatMessageAdded(userMessage))
        dispatch(AgentMutation.ChatBusyChanged(true))

        val history = (state.messages + userMessage).toAgentHistory()
        val config = providerSettingsRepository.config.value
        val assistantId = chatIds.getAndIncrement()
        viewModelScope.launch {
            try {
                dispatch(
                    AgentMutation.ChatMessageAdded(
                        ChatMessage(id = assistantId, role = ChatRole.ASSISTANT, text = ""),
                    ),
                )
                val pending = StringBuilder()
                var lastFlush = 0L
                when (val result = agentLoop.runTurn(config, history) { delta ->
                    if (delta.isNotEmpty()) {
                        pending.append(delta)
                        val now = System.nanoTime()
                        if (now - lastFlush >= STREAM_FLUSH_INTERVAL_NS) {
                            val chunk = pending.toString()
                            pending.setLength(0)
                            lastFlush = now
                            dispatch(AgentMutation.ChatMessageDelta(assistantId, chunk))
                        }
                    }
                }) {
                    is AppResult.Success -> {
                        dispatch(AgentMutation.ChatReplyCompleted(id = assistantId, text = result.data))
                    }

                    is AppResult.Failure -> {
                        if (pending.isNotEmpty()) {
                            dispatch(AgentMutation.ChatMessageDelta(assistantId, pending.toString()))
                            pending.setLength(0)
                        }
                        dispatch(AgentMutation.ChatReplyFailed(id = assistantId, error = result.error))
                    }
                }
            } finally {
                dispatch(AgentMutation.ChatBusyChanged(false))
            }
        }
    }

    private fun addActionMessage(event: AgentUiEvent.UiActionInvoked) {
        val detail = event.payloadJson?.takeIf { it.isNotBlank() }?.let { "\n\npayload：`$it`" }.orEmpty()
        dispatch(
            AgentMutation.ChatMessageAdded(
                ChatMessage(
                    id = chatIds.getAndIncrement(),
                    role = ChatRole.ASSISTANT,
                    text = "动态界面触发了动作 **${event.action.ifBlank { "未命名动作" }}**（界面：`${event.blockId}`）。$detail",
                    isSystemNote = true,
                ),
            ),
        )
    }

    private inline fun writeState(transform: (AgentUiState) -> AgentUiState) {
        _uiState.update(transform)
    }

    private fun dispatch(mutation: AgentMutation) {
        writeState { AgentReducer.reduce(it, mutation) }
    }

    private companion object {
        /** 流式增量合并间隔：约 16 帧/秒刷新 UI，避免每个 token 都触发重组与编译。 */
        const val STREAM_FLUSH_INTERVAL_NS = 60_000_000L
    }
}
