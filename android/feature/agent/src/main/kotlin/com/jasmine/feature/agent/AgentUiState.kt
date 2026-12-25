package com.jasmine.feature.agent

import com.jasmine.core.common.AppError
import com.jasmine.domain.model.AppTheme
import com.jasmine.feature.agent.chat.AssistantContentProcessor
import com.jasmine.feature.agent.chat.ChatMessage
import com.jasmine.feature.agent.chat.initialChatMessages

/** Agent Feature 的屏幕状态：聊天消息、请求状态与跟随全局偏好的主题。 */
internal data class AgentUiState(
    val messages: List<ChatMessage> = initialChatMessages(),
    val busy: Boolean = false,
    val appTheme: AppTheme = AppTheme.SYSTEM,
)

internal sealed interface AgentUiEvent {
    data class SendMessage(val text: String, val sandboxRoot: String = "") : AgentUiEvent
    data class UiActionInvoked(
        val blockId: String,
        val action: String,
        val payloadJson: String? = null,
    ) : AgentUiEvent

    data object CancelReply : AgentUiEvent
}

internal sealed interface AgentMutation {
    data class ChatMessageAdded(val message: ChatMessage) : AgentMutation
    data class ChatMessageDelta(val id: Long, val delta: String) : AgentMutation
    data class ChatReplyCompleted(val id: Long, val text: String) : AgentMutation
    data class ChatReplyFailed(val id: Long, val error: AppError) : AgentMutation
    data class ChatBusyChanged(val busy: Boolean) : AgentMutation
    data class AppThemeLoaded(val theme: AppTheme) : AgentMutation
}

internal object AgentReducer {
    fun reduce(state: AgentUiState, mutation: AgentMutation): AgentUiState = when (mutation) {
        is AgentMutation.ChatMessageAdded -> state.copy(messages = state.messages + mutation.message)
        is AgentMutation.ChatMessageDelta -> state.copy(
            messages = state.messages.map { message ->
                if (message.id == mutation.id) {
                    val text = message.text + mutation.delta
                    message.copy(
                        text = text,
                        segments = AssistantContentProcessor.process(
                            messageId = message.id,
                            raw = text,
                            previous = message.segments,
                            complete = false,
                        ),
                    )
                } else {
                    message
                }
            },
        )
        is AgentMutation.ChatReplyCompleted -> state.copy(
            messages = state.messages.map { message ->
                if (message.id == mutation.id) {
                    message.copy(
                        text = mutation.text,
                        segments = AssistantContentProcessor.process(
                            messageId = message.id,
                            raw = mutation.text,
                            previous = message.segments,
                            complete = true,
                        ),
                    )
                } else {
                    message
                }
            },
        )
        is AgentMutation.ChatReplyFailed -> state.copy(
            messages = state.messages.map { message ->
                if (message.id == mutation.id) message.copy(error = mutation.error) else message
            },
        )
        is AgentMutation.ChatBusyChanged -> state.copy(busy = mutation.busy)
        is AgentMutation.AppThemeLoaded -> state.copy(appTheme = mutation.theme)
    }
}
