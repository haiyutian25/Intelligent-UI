package com.jasmine.data.repository

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.emptyPreferences
import androidx.datastore.preferences.core.stringPreferencesKey
import com.jasmine.core.common.AppResult
import com.jasmine.core.common.ApplicationScope
import com.jasmine.core.common.safeCall
import com.jasmine.core.logger.Logger
import com.jasmine.data.local.LocalErrorMapper
import com.jasmine.domain.model.ProviderConfig
import com.jasmine.domain.repository.ProviderSettingsRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import javax.inject.Inject
import javax.inject.Singleton

/**
 * 供应商配置保存在本地 DataStore；读取失败时退回默认 DeepSeek 配置并记日志。
 *
 * 缓存/同步策略：DataStore 为唯一数据源（SSOT），单一配置流常驻回灌，无网络同步；
 * 配置为应用级全局设置、不含账号业务数据，账号登出/切换不清理（API Key 由用户显式修改）。
 */
@Singleton
class ProviderSettingsRepositoryImpl @Inject constructor(
    private val dataStore: DataStore<Preferences>,
    @ApplicationScope scope: CoroutineScope,
    private val localErrorMapper: LocalErrorMapper,
    private val logger: Logger,
) : ProviderSettingsRepository {
    private val configState: StateFlow<ProviderConfig> = dataStore.data
        .catch { cause ->
            if (cause is CancellationException) throw cause
            logger.error("Provider settings unavailable (${cause.javaClass.simpleName})", cause)
            emit(emptyPreferences())
        }
        .map { preferences ->
            ProviderConfig(
                apiKey = preferences[API_KEY].orEmpty(),
                baseUrl = preferences[BASE_URL]?.takeIf { it.isNotBlank() }
                    ?: ProviderConfig.DEFAULT_BASE_URL,
                model = preferences[MODEL]?.takeIf { it.isNotBlank() }
                    ?: ProviderConfig.DEFAULT_MODEL,
                systemPrompt = when (val stored = preferences[SYSTEM_PROMPT]) {
                    null,
                    ProviderConfig.LEGACY_DEFAULT_SYSTEM_PROMPT,
                    ProviderConfig.PREVIOUS_DEFAULT_SYSTEM_PROMPT -> ProviderConfig.DEFAULT_SYSTEM_PROMPT
                    else -> stored
                },
            )
        }
        .stateIn(scope, SharingStarted.Eagerly, ProviderConfig())

    override val config: StateFlow<ProviderConfig> = configState

    override suspend fun save(config: ProviderConfig): AppResult<Unit> =
        safeCall(localErrorMapper::map) {
            dataStore.edit { preferences ->
                preferences[API_KEY] = config.apiKey.trim()
                preferences[BASE_URL] = config.baseUrl.trim().ifBlank { ProviderConfig.DEFAULT_BASE_URL }
                preferences[MODEL] = config.model.trim().ifBlank { ProviderConfig.DEFAULT_MODEL }
                preferences[SYSTEM_PROMPT] = config.systemPrompt.trim()
            }
            return@safeCall Unit
        }

    private companion object {
        val API_KEY = stringPreferencesKey("provider.apiKey")
        val BASE_URL = stringPreferencesKey("provider.baseUrl")
        val MODEL = stringPreferencesKey("provider.model")
        val SYSTEM_PROMPT = stringPreferencesKey("provider.systemPrompt")
    }
}
