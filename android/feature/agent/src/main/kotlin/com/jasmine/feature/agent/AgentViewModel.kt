package com.jasmine.feature.agent

import androidx.annotation.MainThread
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.jasmine.core.common.AppError
import com.jasmine.domain.repository.ProviderSettingsRepository
import com.jasmine.domain.repository.UiPreferencesRepository
import com.jasmine.feature.agent.chat.ChatMessage
import com.jasmine.feature.agent.chat.ChatRole
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.concurrent.atomic.AtomicLong
import javax.inject.Inject

/**
 * Agent ViewModel：由装配好的 Rust 运行时（UniFFI）驱动会话，
 * 流式文本、工具调用与工具结果统一映射进现有聊天消息分段模型，
 * 继续复用 NSH 聊天界面的 Markdown/JSON/```nsh 渲染能力。
 */
@HiltViewModel
internal class AgentViewModel @Inject constructor(
    private val providerSettingsRepository: ProviderSettingsRepository,
    private val uiPreferencesRepository: UiPreferencesRepository,
    private val runtimeGateway: AgentRuntimeGateway,
) : ViewModel() {
    private val _uiState = MutableStateFlow(AgentUiState())
    val uiState: StateFlow<AgentUiState> = _uiState.asStateFlow()

    private val chatIds = AtomicLong(2L)

    @Volatile
    private var sessionHandle: AgentSessionHandle? = null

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
            is AgentUiEvent.SendMessage -> sendMessage(event.text, event.sandboxRoot)
            is AgentUiEvent.UiActionInvoked -> addActionMessage(event)
            AgentUiEvent.CancelReply -> cancelReply()
        }
    }

    private fun sendMessage(raw: String, sandboxRoot: String) {
        val text = raw.trim()
        val state = uiState.value
        if (text.isBlank() || state.busy) return
        val userMessage = ChatMessage(id = chatIds.getAndIncrement(), role = ChatRole.USER, text = text)
        dispatch(AgentMutation.ChatMessageAdded(userMessage))
        dispatch(AgentMutation.ChatBusyChanged(true))

        val assistantId = chatIds.getAndIncrement()
        dispatch(
            AgentMutation.ChatMessageAdded(
                ChatMessage(id = assistantId, role = ChatRole.ASSISTANT, text = ""),
            ),
        )
        val config = providerSettingsRepository.config.value
        val textBuilder = StringBuilder()
        fun append(delta: String) {
            if (delta.isEmpty()) return
            textBuilder.append(delta)
            dispatch(AgentMutation.ChatMessageDelta(assistantId, delta))
        }
        val listener = object : AgentSessionListener {
            override fun onTextDelta(text: String) {
                append(text)
            }

            override fun onToolCall(name: String, arguments: String) {
                append(toolCallBlock(name, arguments))
            }

            override fun onToolResult(
                name: String,
                output: String,
                truncated: Boolean,
                isError: Boolean,
            ) {
                append(toolResultBlock(name, output, truncated, isError))
            }

            override fun onError(code: String, message: String) {
                dispatch(
                    AgentMutation.ChatReplyFailed(
                        id = assistantId,
                        error = AppError.Business(code, message),
                    ),
                )
            }

            override fun onFinished() {
                sessionHandle = null
                dispatch(AgentMutation.ChatReplyCompleted(id = assistantId, text = textBuilder.toString()))
                dispatch(AgentMutation.ChatBusyChanged(false))
            }
        }

        val request = AgentSessionRequest(
            prompt = text,
            apiKey = config.apiKey.trim(),
            endpoint = chatCompletionsUrl(config.baseUrl),
            model = config.model.trim(),
            sandboxRoot = sandboxRoot.ifBlank { null },
        )
        when (val start = runtimeGateway.startSession(request, listener)) {
            is AgentSessionStart.Started -> {
                sessionHandle = start.handle
            }

            is AgentSessionStart.Failed -> {
                sessionHandle = null
                dispatch(
                    AgentMutation.ChatReplyFailed(
                        id = assistantId,
                        error = AppError.Business(start.code, start.message),
                    ),
                )
                dispatch(AgentMutation.ChatBusyChanged(false))
            }
        }
    }

    private fun cancelReply() {
        sessionHandle?.cancel()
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

    private fun toolCallBlock(name: String, arguments: String): String =
        "\n\n**工具调用 · $name**\n\n```json\n${arguments.ifBlank { "{}" }}\n```\n\n"

    private fun toolResultBlock(
        name: String,
        output: String,
        truncated: Boolean,
        isError: Boolean,
    ): String {
        val flags = buildString {
            if (isError) append("（错误）")
            if (truncated) append("（已截断）")
        }
        return "\n\n**工具结果 · $name**$flags\n\n```\n$output\n```\n\n"
    }
}
