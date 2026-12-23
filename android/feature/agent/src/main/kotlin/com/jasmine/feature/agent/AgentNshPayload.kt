package com.jasmine.feature.agent

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import com.jasmine.core.common.AppError
import com.jasmine.feature.agent.chat.ChatMessage
import com.jasmine.feature.agent.chat.ChatRole
import com.jasmine.feature.agent.chat.ChatSpec
import java.util.Locale

/**
 * 把聊天状态映射成 NSH 可消费的 JSON 兼容结构：
 * NSH 负责整个聊天区域（消息列表、流式回复与动态卡片），Compose 只保留底部输入框。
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
    error?.let { put("errorText", errorText(it)) }
    spec?.let { put("spec", it.toNshSpec()) }
}

private fun ChatSpec.toNshSpec(): Map<String, Any?> = mapOf(
    "title" to title,
    "subtitle" to subtitle,
    "badge" to badge,
    "metrics" to metrics.map { metric ->
        mapOf(
            "label" to metric.label,
            "value" to metric.value,
            "hint" to metric.hint,
        )
    },
    "chips" to chips,
    "actionLabel" to actionLabel,
)

/** Compose 主题色 → NSH `#RRGGBBAA`，保证聊天气泡、卡片与 Compose 输入框色板一致。 */
internal fun Color.toNshHex(): String {
    val argb = toArgb().toLong()
    val rgba = ((argb and 0x00FFFFFFL) shl 8) or ((argb ushr 24) and 0xFFL)
    return String.format(Locale.US, "#%08X", rgba)
}
