package com.jasmine.feature.agent.chat

import com.jasmine.core.common.AppError

internal enum class ChatRole { USER, ASSISTANT }

/**
 * 聊天消息。assistant 的 [text] 保存模型原始输出（Markdown + JSON + ```nsh TSX 混合流），
 * [segments] 是流式解析/编译后的展示分段；user 消息只使用 [text]。
 */
internal data class ChatMessage(
    val id: Long,
    val role: ChatRole,
    val text: String,
    val segments: List<ChatSegment> = emptyList(),
    /** 当前消息对应的错误；非空时标红显示，文案由 Feature Mapper 解析，且不进入模型上下文。 */
    val error: AppError? = null,
    /** 宿主回调等本地提示消息：展示在列表里，但不作为上下文发给模型。 */
    val isSystemNote: Boolean = false,
) {
    val isError: Boolean get() = error != null
}

/** assistant 消息中的一个混合内容分段；id 在整条消息流式更新过程中保持稳定。 */
internal sealed interface ChatSegment {
    val id: String
    val complete: Boolean

    data class Markdown(
        override val id: String,
        val text: String,
    ) : ChatSegment {
        override val complete: Boolean = true
    }

    data class Json(
        override val id: String,
        val text: String,
        val pretty: String?,
        val error: String?,
        override val complete: Boolean,
    ) : ChatSegment

    data class Code(
        override val id: String,
        val language: String,
        val text: String,
        override val complete: Boolean,
    ) : ChatSegment

    data class Nsh(
        override val id: String,
        val source: String,
        /** 编译后的 DIL 程序体（由外层 NSH 的 Sval 解释器直接执行）。 */
        val program: String?,
        val error: String?,
        override val complete: Boolean,
    ) : ChatSegment
}

internal const val WELCOME_TEXT =
    "你好，我是茉莉。请先在右上角「设置」→「供应商设置」中填写 API Key，然后发消息开始对话。\n\n" +
        "我可以在同一条回复里混合输出 Markdown、JSON 与 ```nsh 动态界面（卡片、进度、图表、表单等），直接在这里流式渲染。"

/** 打开聊天主界面的欢迎消息；先提示去供应商设置填写 API Key。 */
internal fun initialChatMessages(): List<ChatMessage> = listOf(
    ChatMessage(
        id = 1L,
        role = ChatRole.ASSISTANT,
        text = WELCOME_TEXT,
        segments = listOf(ChatSegment.Markdown(id = "m1-b0", text = WELCOME_TEXT)),
    ),
)
