package com.jasmine.feature.home

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.navDeepLink
import kotlinx.serialization.Serializable

@Serializable
data object HomeRoute

/**
 * Home 宿主导航图：聊天 UI 由 `:app` 通过 [agentSlot] 注入，
 * Feature 之间不直接依赖，仅共享 Domain 契约与全局状态。
 */
fun NavGraphBuilder.homeGraph(
    agentSlot: @Composable (Modifier) -> Unit,
    agentPreviewSlot: @Composable (Modifier, () -> Unit) -> Unit = { _, _ -> },
) {
    composable<HomeRoute>(
        deepLinks = listOf(navDeepLink { uriPattern = HomeDeepLinks.PATTERN }),
    ) {
        HomeScreen(agentSlot = agentSlot, agentPreviewSlot = agentPreviewSlot)
    }
}
