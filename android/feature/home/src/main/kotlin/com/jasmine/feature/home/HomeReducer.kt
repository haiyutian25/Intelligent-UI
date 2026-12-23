package com.jasmine.feature.home

import com.jasmine.core.ui.EnqueueOutcome
import com.jasmine.core.ui.recoverBlockedActions

internal object HomeReducer {
    fun reduce(state: HomeUiState, mutation: HomeMutation): HomeUiState = when (mutation) {
        is HomeMutation.NavigationStyleLoaded -> state.copy(navigationStyle = mutation.style)
        is HomeMutation.AppThemeLoaded -> state.copy(appTheme = mutation.theme)
        is HomeMutation.AppLanguageLoaded -> state.copy(appLanguage = mutation.language)
        HomeMutation.UpdateCheckStarted -> state.copy(updateCheck = UpdateCheckUi.Checking)
        is HomeMutation.UpdateCheckSucceeded -> state.copy(
            updateCheck = if (mutation.info.hasUpdate) {
                UpdateCheckUi.Available(mutation.info)
            } else {
                UpdateCheckUi.UpToDate
            },
        )
        is HomeMutation.UpdateCheckFailed -> state.copy(
            updateCheck = UpdateCheckUi.Failed(mutation.error),
        )
        HomeMutation.UpdateDownloadStarted -> state.copy(
            updateInstall = UpdateInstallUi.Downloading(0, null),
        )
        is HomeMutation.UpdateDownloadProgress -> state.copy(
            updateInstall = UpdateInstallUi.Downloading(
                mutation.downloadedBytes,
                mutation.totalBytes,
            ),
        )
        is HomeMutation.UpdateDownloadSucceeded -> state.copy(
            updateInstall = UpdateInstallUi.Ready(mutation.path),
        )
        is HomeMutation.UpdateDownloadFailed -> state.copy(
            updateInstall = UpdateInstallUi.Failed(mutation.error),
        )
        HomeMutation.UpdateDownloadCancelled -> state.copy(updateInstall = UpdateInstallUi.Idle)
        HomeMutation.SettingsOpened -> state.copy(isSettingsOpen = true)
        HomeMutation.SettingsDismissed -> state.copy(isSettingsOpen = false)
        is HomeMutation.ProviderConfigLoaded -> state.copy(provider = mutation.config)
        HomeMutation.ErrorCleared -> state.copy(error = null)
        is HomeMutation.EffectConsumed -> state.copy(
            pendingEffects = state.pendingEffects.filterNot { it.id == mutation.id },
        )
        HomeMutation.BlockedActionsRecovered -> {
            val decision = recoverBlockedActions(state.pendingEffects, state.blockedActions)
            state.copy(
                pendingEffects = decision.effects,
                blockedActions = decision.blockedActions,
                effectRecoveryRequired = decision.outcome == EnqueueOutcome.ACTION_BLOCKED,
            )
        }
    }
}
