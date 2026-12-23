package com.jasmine.feature.agent.chat

import com.jasmine.core.common.AppError

internal enum class ChatRole { USER, ASSISTANT }

internal data class ChatMetric(
    val label: String,
    val value: String,
    val hint: String,
)

/** 宿主传给 NSH 的动态界面数据；NSH 只负责按这份数据渲染。 */
internal data class ChatSpec(
    val title: String,
    val subtitle: String,
    val badge: String,
    val metrics: List<ChatMetric>,
    val chips: List<String>,
    val actionLabel: String,
)

internal data class ChatMessage(
    val id: Long,
    val role: ChatRole,
    val text: String,
    val spec: ChatSpec? = null,
    /** 当前消息对应的错误；非空时标红显示，文案由 Feature Mapper 解析，且不进入模型上下文。 */
    val error: AppError? = null,
    /** 宿主回调等本地提示消息：展示在列表里，但不作为上下文发给模型。 */
    val isSystemNote: Boolean = false,
) {
    val isError: Boolean get() = error != null
}

/** 打开聊天主界面的欢迎消息；先提示去供应商设置填写 API Key。 */
internal fun initialChatMessages(): List<ChatMessage> = listOf(
    ChatMessage(
        id = 1L,
        role = ChatRole.ASSISTANT,
        text = "你好，我是基础 Agent Loop。请先在右上角「设置」→「供应商设置」中填写 API Key，然后在这里发消息开始对话。",
        spec = ChatSpec(
            title = "Intelligent UI",
            subtitle = "Agent Loop · NSH 聊天区域 · Compose 输入框",
            badge = "NSH 动态 UI",
            metrics = listOf(
                ChatMetric("聊天区域", "NSH", "消息列表与卡片"),
                ChatMetric("输入框", "Compose", "底部发送栏"),
                ChatMetric("通道", "host", "双向 JSON"),
            ),
            chips = listOf("基础 Agent Loop", "多轮上下文", "点击回传宿主"),
            actionLabel = "查看详情",
        ),
    ),
)

/** 一轮真实模型回复对应的动态卡片：数据来自本次请求结果，由 NSH 负责渲染。 */
internal fun buildReplySpec(model: String, reply: String, elapsedMs: Long): ChatSpec = ChatSpec(
    title = "AI 回复 · 动态界面",
    subtitle = "由 ${model.ifBlank { "模型" }} 生成，NSH 负责渲染",
    badge = "NSH 动态 UI",
    metrics = listOf(
        ChatMetric("模型", model.ifBlank { "—" }, "DeepSeek"),
        ChatMetric("耗时", "${elapsedMs} ms", "本轮请求"),
        ChatMetric("回复", "${reply.length} 字", "模型输出"),
    ),
    chips = listOf("Agent Loop", "多轮上下文", "DeepSeek API", "主题同步"),
    actionLabel = "查看详情",
)
