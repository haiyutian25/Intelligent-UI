package com.jasmine.feature.agent

import androidx.compose.ui.graphics.Color
import com.jasmine.core.common.AppError
import com.jasmine.feature.agent.chat.ChatMessage
import com.jasmine.feature.agent.chat.ChatRole
import com.jasmine.feature.agent.chat.ChatSegment
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AgentNshPayloadTest {
    @Test
    fun mapsMixedSegmentsForNsh() {
        val state = AgentUiState(
            messages = listOf(
                ChatMessage(id = 1L, role = ChatRole.USER, text = "hi"),
                ChatMessage(
                    id = 2L,
                    role = ChatRole.ASSISTANT,
                    text = "# 标题\n```json\n{\"a\":1}\n```\n```nsh\n<Card/>\n```",
                    segments = listOf(
                        ChatSegment.Markdown(id = "m2-b0", text = "# 标题"),
                        ChatSegment.Json(
                            id = "m2-b1",
                            text = "{\"a\":1}",
                            pretty = "{\n  \"a\": 1\n}",
                            error = null,
                            complete = true,
                        ),
                        ChatSegment.Nsh(
                            id = "m2-b2",
                            source = "<Card/>",
                            program = "return __ui(\"card\", {});",
                            error = null,
                            complete = true,
                        ),
                    ),
                ),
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
        val user = messages[0] as Map<*, *>
        assertEquals("user", user["role"])
        assertEquals("hi", user["text"])

        val assistant = messages[1] as Map<*, *>
        val segments = assistant["segments"] as List<*>
        assertEquals(3, segments.size)
        val markdown = segments[0] as Map<*, *>
        assertEquals("markdown", markdown["type"])
        assertEquals("# 标题", markdown["text"])
        val json = segments[1] as Map<*, *>
        assertEquals("json", json["type"])
        assertTrue((json["pretty"] as String).contains("\"a\": 1"))
        val nsh = segments[2] as Map<*, *>
        assertEquals("nsh", nsh["type"])
        assertEquals("return __ui(\"card\", {});", nsh["program"])
        assertFalse(nsh.containsKey("js"))
        assertEquals("<Card/>", nsh["source"])
        assertEquals(true, nsh["complete"])

        val failed = messages[2] as Map<*, *>
        assertEquals("接口返回 HTTP 401", failed["errorText"])
        assertFalse(failed.containsKey("spec"))
        assertNotNull(failed["segments"])
    }

    @Test
    fun convertsComposeColorToNshRgbaHex() {
        assertEquals("#4F46E5FF", Color(0xFF4F46E5).toNshHex())
        assertEquals("#A5B4FC80", Color(0x80A5B4FC).toNshHex())
    }
}
