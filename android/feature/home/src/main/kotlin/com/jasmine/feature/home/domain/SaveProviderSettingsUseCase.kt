package com.jasmine.feature.home.domain

import com.jasmine.core.common.AppResult
import com.jasmine.domain.model.ProviderConfig
import com.jasmine.domain.repository.ProviderSettingsRepository
import javax.inject.Inject

/**
 * 保存供应商配置：统一裁剪空白并为空地址/模型补回默认值，再交给仓库持久化。
 *
 * 这是 Feature 私有的纯 Kotlin 业务规则，放在 Feature 的 domain 包，ViewModel 不直接处理规则。
 */
internal class SaveProviderSettingsUseCase @Inject constructor(
    private val repository: ProviderSettingsRepository,
) {
    suspend operator fun invoke(config: ProviderConfig): AppResult<Unit> = repository.save(
        config.copy(
            apiKey = config.apiKey.trim(),
            baseUrl = config.baseUrl.trim().ifBlank { ProviderConfig.DEFAULT_BASE_URL },
            model = config.model.trim().ifBlank { ProviderConfig.DEFAULT_MODEL },
            systemPrompt = config.systemPrompt.trim(),
        ),
    )
}
