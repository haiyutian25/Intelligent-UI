package com.jasmine.feature.home

import com.jasmine.core.common.AppError
import com.jasmine.core.common.AppResult
import com.jasmine.core.common.NetworkKind
import com.jasmine.core.logger.Logger
import com.jasmine.core.testing.MainDispatcherRule
import com.jasmine.domain.fake.FakeAppLanguageRepository
import com.jasmine.domain.fake.FakeAppUpdateRepository
import com.jasmine.domain.fake.FakeProviderSettingsRepository
import com.jasmine.domain.fake.FakeUiPreferencesRepository
import com.jasmine.domain.model.AppLanguage
import com.jasmine.domain.model.AppTheme
import com.jasmine.domain.model.NavigationStyle
import com.jasmine.domain.model.ProviderConfig
import com.jasmine.domain.usecase.CheckForUpdateUseCase
import com.jasmine.feature.home.domain.SaveProviderSettingsUseCase
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

class HomeViewModelTest {
    @get:Rule
    val mainRule = MainDispatcherRule()

    @Test
    fun settingsOpenAndCloseFollowEvents() = runTest(mainRule.dispatcher) {
        val viewModel = Environment().viewModel()

        viewModel.onEvent(HomeUiEvent.OpenSettings)
        viewModel.onEvent(HomeUiEvent.DismissSettings)
        advanceUntilIdle()

        assertFalse(viewModel.uiState.value.isSettingsOpen)
    }

    @Test
    fun navigationStyleIsSavedAndExposed() = runTest(mainRule.dispatcher) {
        val environment = Environment()
        val viewModel = environment.viewModel()
        advanceUntilIdle()

        viewModel.onEvent(HomeUiEvent.SetNavigationStyle(NavigationStyle.LIQUID))
        advanceUntilIdle()

        assertEquals(NavigationStyle.LIQUID, environment.uiPreferences.saved.single())
        assertEquals(NavigationStyle.LIQUID, viewModel.uiState.value.navigationStyle)
    }

    @Test
    fun appThemeIsSavedAndExposed() = runTest(mainRule.dispatcher) {
        val environment = Environment()
        val viewModel = environment.viewModel()
        advanceUntilIdle()

        viewModel.onEvent(HomeUiEvent.SetAppTheme(AppTheme.DARK))
        advanceUntilIdle()

        assertEquals(AppTheme.DARK, environment.uiPreferences.savedThemes.single())
        assertEquals(AppTheme.DARK, viewModel.uiState.value.appTheme)
    }

    @Test
    fun appLanguageIsSavedAndExposed() = runTest(mainRule.dispatcher) {
        val environment = Environment()
        val viewModel = environment.viewModel()
        advanceUntilIdle()

        viewModel.onEvent(HomeUiEvent.SetAppLanguage(AppLanguage.ENGLISH))
        advanceUntilIdle()

        assertEquals(AppLanguage.ENGLISH, environment.appLanguage.saved.single())
        assertEquals(AppLanguage.ENGLISH, viewModel.uiState.value.appLanguage)
    }

    @Test
    fun currentVersionIsReadAtStartup() = runTest(mainRule.dispatcher) {
        val environment = Environment()
        environment.appUpdate.currentVersion = "2.3.4"

        val viewModel = environment.viewModel()

        assertEquals("2.3.4", viewModel.uiState.value.currentVersion)
    }

    @Test
    fun checkForUpdateReportsNewerRelease() = runTest(mainRule.dispatcher) {
        val environment = Environment()
        environment.appUpdate.updateAvailable("1.2.0")
        val viewModel = environment.viewModel()

        viewModel.onEvent(HomeUiEvent.CheckForUpdate)
        advanceUntilIdle()

        val check = viewModel.uiState.value.updateCheck
        assertTrue(check is UpdateCheckUi.Available)
        assertEquals("1.2.0", (check as UpdateCheckUi.Available).info.latestVersion)
    }

    @Test
    fun failedUpdateCheckStaysOnPageForRetry() = runTest(mainRule.dispatcher) {
        val environment = Environment()
        val error = AppError.Network(NetworkKind.TIMEOUT)
        environment.appUpdate.result = AppResult.Failure(error)
        val viewModel = environment.viewModel()

        viewModel.onEvent(HomeUiEvent.CheckForUpdate)
        advanceUntilIdle()

        assertEquals(UpdateCheckUi.Failed(error), viewModel.uiState.value.updateCheck)
    }

    @Test
    fun providerConfigIsLoadedAndSaved() = runTest(mainRule.dispatcher) {
        val initial = ProviderConfig(apiKey = "sk-test", model = "deepseek-flash")
        val environment = Environment(provider = FakeProviderSettingsRepository(initial))
        val viewModel = environment.viewModel()
        advanceUntilIdle()

        assertEquals(initial, viewModel.uiState.value.provider)

        viewModel.onEvent(
            HomeUiEvent.SaveProvider(
                ProviderConfig(apiKey = " sk-new ", baseUrl = " ", model = " ", systemPrompt = "hi"),
            ),
        )
        advanceUntilIdle()

        val saved = environment.provider.saved.single()
        assertEquals("sk-new", saved.apiKey)
        assertEquals(ProviderConfig.DEFAULT_BASE_URL, saved.baseUrl)
        assertEquals(ProviderConfig.DEFAULT_MODEL, saved.model)
        assertEquals("hi", saved.systemPrompt)
    }

    private class Environment(
        val provider: FakeProviderSettingsRepository = FakeProviderSettingsRepository(),
    ) {
        val uiPreferences = FakeUiPreferencesRepository()
        val appLanguage = FakeAppLanguageRepository()
        val appUpdate = FakeAppUpdateRepository()
        val logger = object : Logger {
            override fun warn(message: String) = Unit
            override fun error(message: String, throwable: Throwable?) = Unit
        }

        fun viewModel() = HomeViewModel(
            uiPreferences,
            appLanguage,
            CheckForUpdateUseCase(appUpdate),
            logger,
            provider,
            SaveProviderSettingsUseCase(provider),
        )
    }
}
