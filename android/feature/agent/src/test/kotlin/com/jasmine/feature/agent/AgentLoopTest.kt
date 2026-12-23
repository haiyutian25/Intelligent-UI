package com.jasmine.feature.agent

import com.jasmine.core.common.AppError
import com.jasmine.core.common.AppResult
import com.jasmine.domain.model.ProviderConfig
import com.jasmine.feature.agent.domain.AgentMessage
import com.jasmine.feature.agent.domain.AgentRole
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** SSE 流式 Agent Loop：请求 stream=true、增量解析、空流重试、reasoning 回退与错误映射。 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class AgentLoopTest {
    private val server = MockWebServer()

    @Before
    fun startServer() {
        server.start()
    }

    @After
    fun stopServer() {
        server.close()
    }

    private fun kotlinx.coroutines.test.TestScope.agentLoop(): AgentLoop =
        AgentLoop(
            baseClient = OkHttpClient(),
            json = Json { ignoreUnknownKeys = true },
            ioDispatcher = StandardTestDispatcher(testScheduler),
        )

    private fun config(apiKey: String = "sk-test") = ProviderConfig(
        apiKey = apiKey,
        baseUrl = server.url("/").toString().trimEnd('/'),
        model = "deepseek-flash",
        systemPrompt = "system prompt",
    )

    private fun contentEvent(text: String) =
        """{"choices":[{"delta":{"content":"$text"}}]}"""

    private fun reasoningEvent(text: String) =
        """{"choices":[{"delta":{"reasoning_content":"$text"}}]}"""

    private fun sse(vararg events: String): MockResponse {
        val body = buildString {
            events.forEach { event ->
                append("data: ")
                append(event)
                append("\n\n")
            }
            append("data: [DONE]\n\n")
        }
        return MockResponse.Builder()
            .addHeader("Content-Type", "text/event-stream")
            .body(body)
            .build()
    }

    @Test
    fun streamsDeltasAndSendsStreamTrueRequest() = runTest {
        server.enqueue(
            sse(
                contentEvent("你好，"),
                contentEvent("我是助手"),
            ),
        )
        val deltas = mutableListOf<String>()

        val result = agentLoop().runTurn(
            config(),
            listOf(AgentMessage(AgentRole.USER, "hi")),
        ) { delta -> deltas += delta }

        assertEquals(AppResult.Success("你好，我是助手"), result)
        assertEquals(listOf("你好，", "我是助手"), deltas)
        val request = server.takeRequest()
        assertEquals("/chat/completions", request.url.encodedPath)
        assertEquals("Bearer sk-test", request.headers["Authorization"])
        assertEquals("text/event-stream", request.headers["Accept"])
        val body = Json.parseToJsonElement(request.body!!.utf8()).jsonObject
        assertEquals("deepseek-flash", body["model"]?.jsonPrimitive?.content)
        assertEquals("true", body["stream"]?.jsonPrimitive?.content)
        val messages = body["messages"]!!.jsonArray
        assertEquals("system", messages[0].jsonObject["role"]?.jsonPrimitive?.content)
        assertEquals("system prompt", messages[0].jsonObject["content"]?.jsonPrimitive?.content)
        assertEquals("user", messages[1].jsonObject["role"]?.jsonPrimitive?.content)
        assertEquals("hi", messages[1].jsonObject["content"]?.jsonPrimitive?.content)
    }

    @Test
    fun emptyStreamRetriesWithinAgentLoop() = runTest {
        server.enqueue(sse())
        server.enqueue(sse(contentEvent("second try")))

        val result = agentLoop().runTurn(
            config(),
            listOf(AgentMessage(AgentRole.USER, "hi")),
        )

        assertEquals(AppResult.Success("second try"), result)
        assertEquals(2, server.requestCount)
        server.takeRequest()
        val retryBody = Json.parseToJsonElement(server.takeRequest().body!!.utf8()).jsonObject
        val retryMessages = retryBody["messages"]!!.jsonArray
        assertEquals("请给出回答。", retryMessages.last().jsonObject["content"]?.jsonPrimitive?.content)
    }

    @Test
    fun reasoningDeltasAreUsedWhenContentStreamIsEmpty() = runTest {
        server.enqueue(sse(reasoningEvent("推理结果")))

        val result = agentLoop().runTurn(
            config(),
            listOf(AgentMessage(AgentRole.USER, "hi")),
        )

        assertEquals(AppResult.Success("推理结果"), result)
    }

    @Test
    fun missingApiKeyReturnsBusinessErrorWithoutRequest() = runTest {
        val result = agentLoop().runTurn(
            config(apiKey = " "),
            listOf(AgentMessage(AgentRole.USER, "hi")),
        )

        val error = (result as AppResult.Failure).error as AppError.Business
        assertEquals("PROVIDER_NOT_CONFIGURED", error.code)
        assertEquals(0, server.requestCount)
    }

    @Test
    fun httpErrorIsExposedWithProviderMessage() = runTest {
        server.enqueue(
            MockResponse.Builder()
                .code(401)
                .body("""{"error":{"message":"invalid api key"}}""")
                .build(),
        )

        val result = agentLoop().runTurn(
            config(),
            listOf(AgentMessage(AgentRole.USER, "hi")),
        )

        val error = (result as AppResult.Failure).error as AppError.Business
        assertEquals("AGENT_HTTP_401", error.code)
        assertTrue(error.message.orEmpty().contains("invalid api key"))
    }

    @Test
    fun nonSseJsonResponseIsRejected() = runTest {
        server.enqueue(
            MockResponse.Builder()
                .addHeader("Content-Type", "application/json")
                .body("""{"choices":[{"message":{"content":"legacy non-stream"}}]}""")
                .build(),
        )

        val result = agentLoop().runTurn(
            config(),
            listOf(AgentMessage(AgentRole.USER, "hi")),
        )

        val error = (result as AppResult.Failure).error as AppError.Business
        assertEquals("AGENT_BAD_STREAM", error.code)
        assertTrue(error.message.orEmpty().contains("SSE"))
    }

    @Test
    fun errorEventInsideStreamFailsTurn() = runTest {
        server.enqueue(sse("""{"error":{"message":"rate limit"}}"""))

        val result = agentLoop().runTurn(
            config(),
            listOf(AgentMessage(AgentRole.USER, "hi")),
        )

        val error = (result as AppResult.Failure).error as AppError.Business
        assertEquals("AGENT_STREAM_ERROR", error.code)
        assertTrue(error.message.orEmpty().contains("rate limit"))
    }
}
