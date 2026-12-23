package com.jasmine.domain.fake

import com.jasmine.core.common.AppResult
import com.jasmine.domain.model.ProviderConfig
import com.jasmine.domain.repository.ProviderSettingsRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

class FakeProviderSettingsRepository(
    initial: ProviderConfig = ProviderConfig(),
) : ProviderSettingsRepository {
    private val state = MutableStateFlow(initial)
    override val config: StateFlow<ProviderConfig> = state.asStateFlow()
    val saved = mutableListOf<ProviderConfig>()
    var saveResult: AppResult<Unit> = AppResult.Success(Unit)

    override suspend fun save(config: ProviderConfig): AppResult<Unit> {
        saved += config
        return when (val result = saveResult) {
            is AppResult.Success -> {
                state.value = config
                result
            }

            is AppResult.Failure -> result
        }
    }
}
