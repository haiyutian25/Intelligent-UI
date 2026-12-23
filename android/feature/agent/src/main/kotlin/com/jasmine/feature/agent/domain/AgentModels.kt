package com.jasmine.feature.agent.domain

/** Agent Loop 对话里的角色。 */
internal enum class AgentRole(val wire: String) {
    USER("user"),
    ASSISTANT("assistant"),
}

/** Agent Loop 发给模型的一条对话消息。 */
internal data class AgentMessage(
    val role: AgentRole,
    val content: String,
)
