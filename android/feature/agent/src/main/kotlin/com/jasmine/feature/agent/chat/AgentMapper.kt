package com.jasmine.feature.agent.chat

import com.jasmine.feature.agent.domain.AgentMessage
import com.jasmine.feature.agent.domain.AgentRole

/** UI 消息 → Agent Loop 对话历史；错误与宿主提示消息不进入模型上下文。 */
internal fun List<ChatMessage>.toAgentHistory(): List<AgentMessage> =
    filterNot { it.isError || it.isSystemNote }
        .map { message ->
            AgentMessage(
                role = if (message.role == ChatRole.USER) AgentRole.USER else AgentRole.ASSISTANT,
                content = message.text,
            )
        }
