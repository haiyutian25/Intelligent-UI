package com.jasmine.feature.agent

import com.jasmine.core.common.AppError
import com.jasmine.core.common.AppResult
import com.jasmine.core.testing.MainDispatcherRule
import com.jasmine.domain.fake.FakeProviderSettingsRepository
import com.jasmine.domain.fake.FakeUiPreferencesRepository
import com.jasmine.domain.model.ProviderConfig
import com.jasmine.feature.agent.domain.AgentMessage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

class AgentViewModelTest {
    @get:Rule
    val mainRule = MainDispatcherRule()

    @Test
    fun sendMessageAddsUserAndAssistantReply() = runTest(mainRule.dispatcher) {
        val config = ProviderConfig(apiKey = "sk-test")
        val agent = FakeAgentLoopManager(AppResult.Success("你好，我是助手"))
        val environment = Environment(provider = FakeProviderSettingsRepository(config), agent = agent)
        val viewModel = environment.viewModel()
        advanceUntilIdle()

        viewModel.onEvent(AgentUiEvent.SendMessage("hi"))
        advanceUntilIdle()

        val messages = viewModel.uiState.value.messages
        assertEquals("hi", messages[messages.size - 2].text)
        assertEquals("你好，我是助手", messages.last().text)
        assertFalse(messages.last().isError)
        assertTrue(messages.last().spec != null)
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
    fun nshActionAddsSystemNoteWithoutSendingToModel() = runTest(mainRule.dispatcher) {
        val agent = FakeAgentLoopManager(AppResult.Success("ok"))
        val viewModel = Environment(agent = agent).viewModel()
        advanceUntilIdle()

        viewModel.onEvent(AgentUiEvent.NshActionInvoked("查看详情"))
        advanceUntilIdle()

        val last = viewModel.uiState.value.messages.last()
        assertTrue(last.isSystemNote)
        assertTrue(last.text.contains("查看详情"))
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
