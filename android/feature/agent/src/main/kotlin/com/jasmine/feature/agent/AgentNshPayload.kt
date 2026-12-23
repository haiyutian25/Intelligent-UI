package com.jasmine.feature.agent

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import com.jasmine.core.common.AppError
import com.jasmine.feature.agent.chat.ChatMessage
import com.jasmine.feature.agent.chat.ChatRole
import com.jasmine.feature.agent.chat.ChatSegment
import java.util.Locale

/**
 * 把聊天状态映射成 NSH 可消费的 JSON 兼容结构：
 * NSH 负责整个聊天区域（Markdown/JSON/代码块与动态界面占位/宿主组件），Compose 只保留底部输入框。
 */
internal fun AgentUiState.toNshChatPayload(
    dark: Boolean,
    palette: Map<String, String>,
    errorText: (AppError) -> String,
): Map<String, Any?> = mapOf(
    "messages" to messages.map { message -> message.toNshMessage(errorText) },
    "busy" to busy,
    "dark" to dark,
    "palette" to palette,
)

private fun ChatMessage.toNshMessage(errorText: (AppError) -> String): Map<String, Any?> = buildMap {
    put("id", id.toString())
    put("role", if (role == ChatRole.USER) "user" else "assistant")
    put("text", text)
    put("isSystemNote", isSystemNote)
    put("segments", segments.map { it.toNshSegment() })
    error?.let { put("errorText", errorText(it)) }
}

private fun ChatSegment.toNshSegment(): Map<String, Any?> = when (this) {
    is ChatSegment.Markdown -> mapOf(
        "id" to id,
        "type" to "markdown",
        "text" to text,
        "complete" to complete,
    )

    is ChatSegment.Json -> buildMap {
        put("id", id)
        put("type", "json")
        put("text", text)
        put("complete", complete)
        pretty?.let { put("pretty", it) }
        error?.let { put("error", it) }
    }

    is ChatSegment.Code -> mapOf(
        "id" to id,
        "type" to "code",
        "language" to language,
        "text" to text,
        "complete" to complete,
    )

    is ChatSegment.Nsh -> buildMap {
        put("id", id)
        put("type", "nsh")
        put("source", source)
        put("complete", complete)
        program?.let { put("program", it) }
        error?.let { put("error", it) }
    }
}

/** Compose 主题色 → NSH `#RRGGBBAA`，保证聊天气泡、卡片与 Compose 输入框色板一致。 */
internal fun Color.toNshHex(): String {
    val argb = toArgb().toLong()
    val rgba = ((argb and 0x00FFFFFFL) shl 8) or ((argb ushr 24) and 0xFFL)
    return String.format(Locale.US, "#%08X", rgba)
}
