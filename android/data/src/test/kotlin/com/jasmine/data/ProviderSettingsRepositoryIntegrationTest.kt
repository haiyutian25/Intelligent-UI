package com.jasmine.data

import android.content.Context
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.test.core.app.ApplicationProvider
import com.jasmine.core.common.AppResult
import com.jasmine.core.logger.Logger
import com.jasmine.data.local.LocalErrorMapper
import com.jasmine.data.repository.ProviderSettingsRepositoryImpl
import com.jasmine.domain.model.ProviderConfig
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File
import java.util.UUID

/** 供应商设置：默认 DeepSeek 配置、写入后回灌、空地址/模型回落默认值。 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class ProviderSettingsRepositoryIntegrationTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val logger = object : Logger {
        override fun warn(message: String) = Unit
        override fun error(message: String, throwable: Throwable?) = Unit
    }

    private fun TestScope.repository(): ProviderSettingsRepositoryImpl {
        val dataStore = PreferenceDataStoreFactory.create(scope = backgroundScope) {
            File(context.cacheDir, "provider-${UUID.randomUUID()}.preferences_pb")
        }
        return ProviderSettingsRepositoryImpl(
            dataStore = dataStore,
            scope = backgroundScope,
            localErrorMapper = LocalErrorMapper(logger),
            logger = logger,
        )
    }

    @Test
    fun defaultsToDeepSeekPreset() = runTest {
        val repository = repository()
        advanceUntilIdle()

        assertEquals(ProviderConfig(), repository.config.value)
        assertEquals(ProviderConfig.DEFAULT_BASE_URL, repository.config.value.baseUrl)
        assertEquals(ProviderConfig.DEFAULT_MODEL, repository.config.value.model)
    }

    @Test
    fun savePersistsTrimmedValuesAndFallsBackForBlankFields() = runTest {
        val repository = repository()
        advanceUntilIdle()

        val result = repository.save(
            ProviderConfig(
                apiKey = " sk-test ",
                baseUrl = " ",
                model = "",
                systemPrompt = " 提示词 ",
            ),
        )
        assertTrue(result is AppResult.Success)
        advanceUntilIdle()

        val saved = repository.config.value
        assertEquals("sk-test", saved.apiKey)
        assertEquals(ProviderConfig.DEFAULT_BASE_URL, saved.baseUrl)
        assertEquals(ProviderConfig.DEFAULT_MODEL, saved.model)
        assertEquals("提示词", saved.systemPrompt)
    }
}
