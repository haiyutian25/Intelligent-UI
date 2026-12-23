package com.jasmine.domain.repository

import com.jasmine.core.common.AppResult
import com.jasmine.domain.model.ProviderConfig
import kotlinx.coroutines.flow.StateFlow

/** 模型供应商设置：独立于界面偏好，单独存放 API Key、接口地址、模型与系统提示词。 */
interface ProviderSettingsRepository {
    val config: StateFlow<ProviderConfig>

    suspend fun save(config: ProviderConfig): AppResult<Unit>
}
