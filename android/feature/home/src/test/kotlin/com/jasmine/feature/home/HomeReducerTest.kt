package com.jasmine.feature.home

import com.jasmine.core.common.AppError
import com.jasmine.core.ui.EffectKind
import com.jasmine.core.ui.PendingEffect
import com.jasmine.core.ui.UiText
import com.jasmine.domain.model.AppLanguage
import com.jasmine.domain.model.AppTheme
import com.jasmine.domain.model.NavigationStyle
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HomeReducerTest {
    @Test
    fun settingsPageVisibilityFollowsUserIntent() {
        val opened = HomeReducer.reduce(HomeUiState(), HomeMutation.SettingsOpened)
        assertTrue(opened.isSettingsOpen)

        val dismissed = HomeReducer.reduce(opened, HomeMutation.SettingsDismissed)
        assertFalse(dismissed.isSettingsOpen)
    }

    @Test
    fun themeLanguageAndNavigationComeFromTheRepository() {
        val themed = HomeReducer.reduce(HomeUiState(), HomeMutation.AppThemeLoaded(AppTheme.DARK))
        assertEquals(AppTheme.DARK, themed.appTheme)

        val translated = HomeReducer.reduce(
            themed,
            HomeMutation.AppLanguageLoaded(AppLanguage.ENGLISH),
        )
        assertEquals(AppLanguage.ENGLISH, translated.appLanguage)

        val styled = HomeReducer.reduce(
            translated,
            HomeMutation.NavigationStyleLoaded(NavigationStyle.LIQUID),
        )
        assertEquals(NavigationStyle.LIQUID, styled.navigationStyle)
    }

    @Test
    fun errorIsClearedByDismiss() {
        val state = HomeUiState(error = AppError.Unknown)

        assertNull(HomeReducer.reduce(state, HomeMutation.ErrorCleared).error)
    }

    @Test
    fun consumedEffectLeavesTheQueue() {
        val effect = PendingEffect(7, "key", EffectKind.MESSAGE, HomeUiEffect.ShowMessage(UiText.RawString("x")))
        val state = HomeUiState(pendingEffects = listOf(effect))

        val consumed = HomeReducer.reduce(state, HomeMutation.EffectConsumed(7))

        assertTrue(consumed.pendingEffects.isEmpty())
    }
}
