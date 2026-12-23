package com.jasmine.feature.home

import com.jasmine.core.common.AppError
import com.jasmine.domain.model.AppLanguage
import com.jasmine.domain.model.AppTheme
import com.jasmine.domain.model.AppUpdateInfo
import com.jasmine.domain.model.NavigationStyle
import com.jasmine.domain.model.ProviderConfig

internal sealed interface HomeMutation {
    data class NavigationStyleLoaded(val style: NavigationStyle) : HomeMutation
    data class AppThemeLoaded(val theme: AppTheme) : HomeMutation
    data class AppLanguageLoaded(val language: AppLanguage) : HomeMutation
    data object UpdateCheckStarted : HomeMutation
    data class UpdateCheckSucceeded(val info: AppUpdateInfo) : HomeMutation
    data class UpdateCheckFailed(val error: AppError) : HomeMutation
    data object UpdateDownloadStarted : HomeMutation
    data class UpdateDownloadProgress(
        val downloadedBytes: Long,
        val totalBytes: Long?,
    ) : HomeMutation
    data class UpdateDownloadSucceeded(val path: String) : HomeMutation
    data class UpdateDownloadFailed(val error: AppError) : HomeMutation
    data object UpdateDownloadCancelled : HomeMutation
    data object SettingsOpened : HomeMutation
    data object SettingsDismissed : HomeMutation
    data class ProviderConfigLoaded(val config: ProviderConfig) : HomeMutation
    data object ErrorCleared : HomeMutation
    data class EffectConsumed(val id: Long) : HomeMutation
    data object BlockedActionsRecovered : HomeMutation
}
