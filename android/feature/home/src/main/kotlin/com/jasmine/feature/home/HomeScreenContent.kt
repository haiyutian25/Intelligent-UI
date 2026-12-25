package com.jasmine.feature.home

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.jasmine.core.designsystem.JasmineTheme
import com.jasmine.core.designsystem.floating.FloatingActionItem
import com.jasmine.core.designsystem.floating.FloatingTopBar
import com.jasmine.core.designsystem.floating.FloatingTopBarStyle
import com.jasmine.core.ui.asString
import com.jasmine.domain.model.AppLanguage
import com.jasmine.domain.model.AppTheme
import com.jasmine.domain.model.NavigationStyle
import com.jasmine.domain.model.ProviderConfig

/** 顶部悬浮按钮的统一外观：主界面与设置页共用。 */
@Composable
internal fun surfaceFloatingStyle(): FloatingTopBarStyle = FloatingTopBarStyle(
    containerColor = MaterialTheme.colorScheme.surface.copy(alpha = 0.94f),
    contentColor = MaterialTheme.colorScheme.onSurface,
    elevation = 6.dp,
)

@Composable
internal fun HomeScreenContent(
    state: HomeUiState,
    agentSlot: @Composable (Modifier) -> Unit = {},
    onOpenSettings: () -> Unit,
    onDismissSettings: () -> Unit,
    onSelectNavigationStyle: (NavigationStyle) -> Unit,
    onSelectAppTheme: (AppTheme) -> Unit,
    onSelectAppLanguage: (AppLanguage) -> Unit,
    onCheckForUpdate: () -> Unit,
    onDownloadUpdate: () -> Unit,
    onCancelUpdateDownload: () -> Unit,
    onInstallUpdate: (String) -> Unit,
    onDismissError: () -> Unit,
    onSaveProvider: (ProviderConfig) -> Unit = {},
    onOpenAgentPreview: () -> Unit = {},
) {
    val context = LocalContext.current
    val focusManager = LocalFocusManager.current
    val keyboardController = LocalSoftwareKeyboardController.current

    Box(Modifier.fillMaxSize()) {
        // 聊天由 :app 注入的独立 :feature:agent slot 渲染；Home 不依赖 Agent Feature。
        // 设置页覆盖在聊天之上而不卸载聊天区域，避免返回时 NSH 动态界面状态被重置。
        agentSlot(Modifier.fillMaxSize())

        if (state.isSettingsOpen) {
            SettingsRoute(
                state = state,
                onBack = onDismissSettings,
                onSelectNavigationStyle = onSelectNavigationStyle,
                onSelectAppTheme = onSelectAppTheme,
                onSelectAppLanguage = onSelectAppLanguage,
                onCheckForUpdate = onCheckForUpdate,
                onDownloadUpdate = onDownloadUpdate,
                onCancelUpdateDownload = onCancelUpdateDownload,
                onInstallUpdate = onInstallUpdate,
                provider = state.provider,
                onSaveProvider = onSaveProvider,
                onOpenAgentPreview = onOpenAgentPreview,
            )
        } else {
            FloatingTopBar(
                items = listOf(
                    FloatingActionItem(
                        id = "settings",
                        contentDescription = stringResource(R.string.settings_title),
                        icon = Icons.Filled.Settings,
                        onClick = {
                            focusManager.clearFocus()
                            keyboardController?.hide()
                            onOpenSettings()
                        },
                    ),
                ),
                modifier = Modifier.align(Alignment.TopEnd),
                style = surfaceFloatingStyle(),
            )

            state.error?.let { error ->
                ErrorBanner(
                    message = error.toHomeUiText().asString(context),
                    onDismiss = onDismissError,
                    modifier = Modifier.align(Alignment.BottomCenter),
                )
            }
        }
    }
}

@Composable
private fun ErrorBanner(
    message: String,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        color = MaterialTheme.colorScheme.surface,
        shape = RoundedCornerShape(16.dp),
        shadowElevation = 8.dp,
        modifier = modifier.padding(horizontal = 16.dp, vertical = 12.dp),
    ) {
        Row(
            modifier = Modifier.padding(start = 16.dp, end = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = message,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.padding(vertical = 8.dp),
            )
            TextButton(onClick = onDismiss) { Text("知道了") }
        }
    }
}

@Preview
@Composable
private fun HomeContentPreview() {
    JasmineTheme {
        HomeScreenContent(
            state = HomeUiState(),
            onOpenSettings = {},
            onDismissSettings = {},
            onSelectNavigationStyle = {},
            onSelectAppTheme = {},
            onSelectAppLanguage = {},
            onCheckForUpdate = {},
            onDownloadUpdate = {},
            onCancelUpdateDownload = {},
            onInstallUpdate = {},
            onDismissError = {},
        )
    }
}
