package com.jasmine.feature.agent

import androidx.compose.ui.graphics.Color
import com.jasmine.core.common.AppError
import com.jasmine.feature.agent.chat.ChatMessage
import com.jasmine.feature.agent.chat.ChatMetric
import com.jasmine.feature.agent.chat.ChatRole
import com.jasmine.feature.agent.chat.ChatSpec
import org.junit.Assert.assertEquals
import org.junit.Test

class AgentNshPayloadTest {
    @Test
    fun mapsMessagesSpecsAndErrorsForNsh() {
        val spec = ChatSpec(
            title = "回复卡片",
            subtitle = "副标题",
            badge = "NSH",
            metrics = listOf(ChatMetric("模型", "deepseek-flash", "DeepSeek")),
            chips = listOf("Agent Loop"),
            actionLabel = "查看详情",
        )
        val state = AgentUiState(
            messages = listOf(
                ChatMessage(id = 1L, role = ChatRole.USER, text = "hi"),
                ChatMessage(id = 2L, role = ChatRole.ASSISTANT, text = "你好", spec = spec),
                ChatMessage(
                    id = 3L,
                    role = ChatRole.ASSISTANT,
                    text = "",
                    error = AppError.Business("AGENT_HTTP_401", "接口返回 HTTP 401"),
                ),
            ),
            busy = true,
        )

        val payload = state.toNshChatPayload(
            dark = true,
            palette = mapOf("primary" to "#4F46E5FF"),
            errorText = { error -> (error as AppError.Business).message.orEmpty() },
        )

        assertEquals(true, payload["dark"])
        assertEquals(true, payload["busy"])
        assertEquals(mapOf("primary" to "#4F46E5FF"), payload["palette"])

        val messages = payload["messages"] as List<*>
        assertEquals(3, messages.size)

        val user = messages[0] as Map<*, *>
        assertEquals("1", user["id"])
        assertEquals("user", user["role"])
        assertEquals("hi", user["text"])
        assertEquals(false, user["isSystemNote"])

        val assistant = messages[1] as Map<*, *>
        assertEquals("assistant", assistant["role"])
        assertEquals("你好", assistant["text"])
        val specMap = assistant["spec"] as Map<*, *>
        assertEquals("回复卡片", specMap["title"])
        assertEquals("查看详情", specMap["actionLabel"])
        val metric = (specMap["metrics"] as List<*>).single() as Map<*, *>
        assertEquals("deepseek-flash", metric["value"])

        val failed = messages[2] as Map<*, *>
        assertEquals("接口返回 HTTP 401", failed["errorText"])
        assertEquals(false, failed.containsKey("spec"))
    }

    @Test
    fun convertsComposeColorToNshRgbaHex() {
        assertEquals("#4F46E5FF", Color(0xFF4F46E5).toNshHex())
        assertEquals("#A5B4FC80", Color(0x80A5B4FC).toNshHex())
    }
}
