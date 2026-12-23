package com.jasmine.feature.home

import androidx.activity.ComponentActivity
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.jasmine.core.designsystem.JasmineTheme
import com.jasmine.domain.model.AppLanguage
import com.jasmine.domain.model.AppTheme
import com.jasmine.domain.model.NavigationStyle
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** 设置页与供应商入口的 JVM Compose 断言。 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], qualifiers = "zh")
class HomeScreenContentTest {
    @get:Rule
    val composeRule = createAndroidComposeRule<ComponentActivity>()

    private fun setContent(
        state: HomeUiState = HomeUiState(isSettingsOpen = true),
        onOpenSettings: () -> Unit = {},
        onSelectNavigationStyle: (NavigationStyle) -> Unit = {},
        onSelectAppTheme: (AppTheme) -> Unit = {},
        onSelectAppLanguage: (AppLanguage) -> Unit = {},
    ) {
        composeRule.setContent {
            JasmineTheme {
                HomeScreenContent(
                    state = state,
                    onOpenSettings = onOpenSettings,
                    onDismissSettings = {},
                    onSelectNavigationStyle = onSelectNavigationStyle,
                    onSelectAppTheme = onSelectAppTheme,
                    onSelectAppLanguage = onSelectAppLanguage,
                    onCheckForUpdate = {},
                    onDownloadUpdate = {},
                    onCancelUpdateDownload = {},
                    onInstallUpdate = {},
                    onDismissError = {},
                )
            }
        }
    }

    @Test
    fun settingsMenuHasProviderEntry() {
        setContent()

        composeRule.onNodeWithText("外观与语言").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText("供应商设置").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText("未配置").assertIsDisplayed()
    }

    @Test
    fun aboutPageShowsBrandAndVersion() {
        setContent(HomeUiState(isSettingsOpen = true, currentVersion = "1.0.2"))

        composeRule.onNodeWithText("关于").performScrollTo().performClick()

        composeRule.onNodeWithText("茉莉").assertIsDisplayed()
        composeRule.onNodeWithText("版本 1.0.2").assertIsDisplayed()
    }

    @Test
    fun languageSubpageStillSwitchesLanguage() {
        var selected: AppLanguage? = null
        setContent(onSelectAppLanguage = { selected = it })

        composeRule.onNodeWithText("语言").performScrollTo().performClick()
        composeRule.onNodeWithText("English").performClick()

        assertEquals(AppLanguage.ENGLISH, selected)
    }

    @Test
    fun themeSelectionStillWorks() {
        var theme: AppTheme? = null
        setContent(onSelectAppTheme = { theme = it })

        composeRule.onNodeWithText("深色").performScrollTo().performClick()

        assertEquals(AppTheme.DARK, theme)
    }

    @Test
    fun navigationStyleSubpageStillSwitchesStyle() {
        var style: NavigationStyle? = null
        setContent(onSelectNavigationStyle = { style = it })

        composeRule.onNodeWithText("导航样式").performScrollTo().performClick()
        composeRule.onNodeWithText("液体凸起").performClick()

        assertEquals(NavigationStyle.LIQUID, style)
    }
}
