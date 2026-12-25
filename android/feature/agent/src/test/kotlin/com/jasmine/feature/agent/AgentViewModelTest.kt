package com.jasmine.feature.agent

import com.jasmine.core.common.AppError
import com.jasmine.core.testing.MainDispatcherRule
import com.jasmine.domain.fake.FakeProviderSettingsRepository
import com.jasmine.domain.fake.FakeUiPreferencesRepository
import com.jasmine.domain.model.ProviderConfig
import com.jasmine.feature.agent.chat.ChatSegment
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

class AgentViewModelTest {
    @get:Rule
    val mainRule = MainDispatcherRule()

    private val mixedReply = """
        # 今日总结
        ```json
        {"done": 3}
        ```
        ```nsh
        <card gap={2}>
          <ChecklistWidget
            sections={[{ name: "任务", items: ["需求分析"] }]}
          />
          <text>完成度：60%</text>
        </card>
        ```
    """.trimIndent()

    @Test
    fun sendMessageStreamsMixedContentAndCompilesNshSegments() = runTest(mainRule.dispatcher) {
        val config = ProviderConfig(apiKey = "sk-test")
        val gateway = FakeAgentRuntimeGateway()
        val viewModel = Environment(provider = FakeProviderSettingsRepository(config), gateway = gateway).viewModel()
        advanceUntilIdle()

        viewModel.onEvent(AgentUiEvent.SendMessage("hi"))
        advanceUntilIdle()

        val listener = gateway.lastListener
        assertNotNull(listener)
        val half = mixedReply.length / 2
        listener!!.onTextDelta(mixedReply.take(half))
        listener.onTextDelta(mixedReply.drop(half))
        listener.onFinished()
        advanceUntilIdle()

        val messages = viewModel.uiState.value.messages
        assertEquals("hi", messages[messages.size - 2].text)
        val last = messages.last()
        assertEquals(mixedReply, last.text)
        assertFalse(last.isError)
        assertTrue(last.segments.any { it is ChatSegment.Markdown })
        assertTrue(last.segments.any { it is ChatSegment.Json && it.pretty != null })
        val nsh = last.segments.filterIsInstance<ChatSegment.Nsh>().single()
        assertNotNull(nsh.program)
        assertTrue(nsh.program!!.contains("__ui(\"ChecklistWidget\""))
        assertTrue(nsh.complete)
        assertFalse(viewModel.uiState.value.busy)
        val request = gateway.lastRequest!!
        assertEquals("hi", request.prompt)
        assertEquals("sk-test", request.apiKey)
        assertEquals("https://api.deepseek.com/chat/completions", request.endpoint)
        assertEquals("deepseek-flash", request.model)
    }

    @Test
    fun toolCallAndResultAreRenderedAsMarkdownSegments() = runTest(mainRule.dispatcher) {
        val gateway = FakeAgentRuntimeGateway()
        val viewModel = Environment(gateway = gateway).viewModel()
        advanceUntilIdle()

        viewModel.onEvent(AgentUiEvent.SendMessage("读取文件"))
        val listener = gateway.lastListener!!
        listener.onTextDelta("我先读取文件")
        listener.onToolCall("read_file", """{"path":"note.txt"}""")
        listener.onToolResult("read_file", "hello sandbox", truncated = true, isError = false)
        listener.onTextDelta("读取完成")
        listener.onFinished()
        advanceUntilIdle()

        val last = viewModel.uiState.value.messages.last()
        assertTrue(last.text.contains("工具调用 · read_file"))
        assertTrue(last.text.contains("工具结果 · read_file**（已截断）"))
        assertTrue(last.text.contains("hello sandbox"))
        assertTrue(last.text.contains("读取完成"))
        assertTrue(last.segments.any { it is ChatSegment.Code })
    }

    @Test
    fun listenerErrorIsStoredAsErrorForUiMapper() = runTest(mainRule.dispatcher) {
        val gateway = FakeAgentRuntimeGateway()
        val viewModel = Environment(gateway = gateway).viewModel()
        advanceUntilIdle()

        viewModel.onEvent(AgentUiEvent.SendMessage("hi"))
        val listener = gateway.lastListener!!
        listener.onError("E_MODEL_UNAVAILABLE", "模型请求失败")
        listener.onFinished()
        advanceUntilIdle()

        val last = viewModel.uiState.value.messages.last()
        assertTrue(last.isError)
        assertEquals(AppError.Business("E_MODEL_UNAVAILABLE", "模型请求失败"), last.error)
        assertEquals("", last.text)
        assertFalse(viewModel.uiState.value.busy)
    }

    @Test
    fun synchronousSessionStartFailureIsStoredAsError() = runTest(mainRule.dispatcher) {
        val gateway = FakeAgentRuntimeGateway(
            startResult = AgentSessionStart.Failed("E_NO_CREDENTIAL", "未配置模型凭据"),
        )
        val viewModel = Environment(gateway = gateway).viewModel()
        advanceUntilIdle()

        viewModel.onEvent(AgentUiEvent.SendMessage("hi"))
        advanceUntilIdle()

        val last = viewModel.uiState.value.messages.last()
        assertTrue(last.isError)
        assertEquals(AppError.Business("E_NO_CREDENTIAL", "未配置模型凭据"), last.error)
        assertEquals("", last.text)
        assertFalse(viewModel.uiState.value.busy)
    }

    @Test
    fun cancelReplyCancelsActiveSessionHandle() = runTest(mainRule.dispatcher) {
        val gateway = FakeAgentRuntimeGateway()
        val viewModel = Environment(gateway = gateway).viewModel()
        advanceUntilIdle()

        viewModel.onEvent(AgentUiEvent.SendMessage("hi"))
        assertTrue(viewModel.uiState.value.busy)
        viewModel.onEvent(AgentUiEvent.CancelReply)
        assertTrue(gateway.cancelled)
        gateway.lastListener!!.onError("E_CANCELLED", "会话已取消")
        gateway.lastListener!!.onFinished()
        advanceUntilIdle()
        assertFalse(viewModel.uiState.value.busy)
        assertTrue(viewModel.uiState.value.messages.last().isError)
    }

    @Test
    fun uiActionAddsSystemNoteWithoutSendingToModel() = runTest(mainRule.dispatcher) {
        val gateway = FakeAgentRuntimeGateway()
        val viewModel = Environment(gateway = gateway).viewModel()
        advanceUntilIdle()

        viewModel.onEvent(AgentUiEvent.UiActionInvoked("m4-b1", "add_task", """{"name":"测试"}"""))
        advanceUntilIdle()

        val last = viewModel.uiState.value.messages.last()
        assertTrue(last.isSystemNote)
        assertTrue(last.text.contains("add_task"))
        assertTrue(last.text.contains("m4-b1"))
        assertEquals(null, gateway.lastRequest)
    }

    private class FakeAgentRuntimeGateway(
        private val startResult: AgentSessionStart = AgentSessionStart.Started(
            object : AgentSessionHandle {
                override fun cancel() = Unit
            },
        ),
    ) : AgentRuntimeGateway {
        var lastRequest: AgentSessionRequest? = null
        var lastListener: AgentSessionListener? = null
        var cancelled = false

        override fun loadPreview(): AgentPreviewLoad = AgentPreviewLoad.Failed("E_TEST", "not used")

        override fun startSession(
            request: AgentSessionRequest,
            listener: AgentSessionListener,
        ): AgentSessionStart {
            lastRequest = request
            lastListener = listener
            return when (val result = startResult) {
                is AgentSessionStart.Started -> AgentSessionStart.Started(
                    object : AgentSessionHandle {
                        override fun cancel() {
                            cancelled = true
                        }
                    },
                )

                is AgentSessionStart.Failed -> result
            }
        }
    }

    private class Environment(
        val provider: FakeProviderSettingsRepository = FakeProviderSettingsRepository(
            ProviderConfig(apiKey = "sk-test"),
        ),
        val gateway: FakeAgentRuntimeGateway = FakeAgentRuntimeGateway(),
        val uiPreferences: FakeUiPreferencesRepository = FakeUiPreferencesRepository(),
    ) {
        fun viewModel() = AgentViewModel(provider, uiPreferences, gateway)
    }
}
