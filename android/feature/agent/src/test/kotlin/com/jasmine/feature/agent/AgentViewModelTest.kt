package com.jasmine.feature.agent

import com.jasmine.core.common.AppError
import com.jasmine.core.common.AppResult
import com.jasmine.core.testing.MainDispatcherRule
import com.jasmine.domain.fake.FakeProviderSettingsRepository
import com.jasmine.domain.fake.FakeUiPreferencesRepository
import com.jasmine.domain.model.ProviderConfig
import com.jasmine.feature.agent.chat.ChatSegment
import com.jasmine.feature.agent.domain.AgentMessage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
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
        val agent = FakeAgentLoopManager(AppResult.Success(mixedReply))
        val environment = Environment(provider = FakeProviderSettingsRepository(config), agent = agent)
        val viewModel = environment.viewModel()
        advanceUntilIdle()

        viewModel.onEvent(AgentUiEvent.SendMessage("hi"))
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
        assertFalse(nsh.program!!.contains("__registerDilComponent"))
        assertFalse(nsh.program!!.contains("nsh:rt"))
        assertTrue(nsh.complete)
        assertFalse(viewModel.uiState.value.busy)
        assertEquals(config, agent.lastConfig)
    }

    @Test
    fun failureIsStoredAsErrorForUiMapper() = runTest(mainRule.dispatcher) {
        val error = AppError.Business("AGENT_HTTP_401", "接口返回 HTTP 401")
        val viewModel = Environment(agent = FakeAgentLoopManager(AppResult.Failure(error))).viewModel()
        advanceUntilIdle()

        viewModel.onEvent(AgentUiEvent.SendMessage("hi"))
        advanceUntilIdle()

        val last = viewModel.uiState.value.messages.last()
        assertTrue(last.isError)
        assertEquals(error, last.error)
        assertEquals("", last.text)
        assertFalse(viewModel.uiState.value.busy)
    }

    @Test
    fun uiActionAddsSystemNoteWithoutSendingToModel() = runTest(mainRule.dispatcher) {
        val agent = FakeAgentLoopManager(AppResult.Success("ok"))
        val viewModel = Environment(agent = agent).viewModel()
        advanceUntilIdle()

        viewModel.onEvent(AgentUiEvent.UiActionInvoked("m4-b1", "add_task", """{"name":"测试"}"""))
        advanceUntilIdle()

        val last = viewModel.uiState.value.messages.last()
        assertTrue(last.isSystemNote)
        assertTrue(last.text.contains("add_task"))
        assertTrue(last.text.contains("m4-b1"))
        assertTrue(agent.calls.isEmpty())
    }

    private class FakeAgentLoopManager(
        private val result: AppResult<String>,
    ) : AgentLoop(OkHttpClient(), Json, Dispatchers.Unconfined) {
        var lastConfig: ProviderConfig? = null
        val calls = mutableListOf<List<AgentMessage>>()

        override suspend fun runTurn(
            config: ProviderConfig,
            history: List<AgentMessage>,
            onDelta: suspend (String) -> Unit,
        ): AppResult<String> {
            lastConfig = config
            calls += history
            if (result is AppResult.Success && result.data.isNotEmpty()) {
                val half = result.data.length / 2
                onDelta(result.data.take(half))
                onDelta(result.data.drop(half))
            }
            return result
        }
    }

    private class Environment(
        val provider: FakeProviderSettingsRepository = FakeProviderSettingsRepository(
            ProviderConfig(apiKey = "sk-test"),
        ),
        val agent: FakeAgentLoopManager = FakeAgentLoopManager(AppResult.Success("ok")),
        val uiPreferences: FakeUiPreferencesRepository = FakeUiPreferencesRepository(),
    ) {
        fun viewModel() = AgentViewModel(provider, uiPreferences, agent)
    }
}
