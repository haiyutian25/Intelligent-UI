package com.jasmine.docstest

import androidx.compose.runtime.Composable
import androidx.navigation.NavGraphBuilder
import com.jasmine.core.common.AppError
import com.jasmine.core.common.asAppResult
import com.jasmine.core.common.resubscribeOnFailure
import com.jasmine.core.ui.EffectKind
import com.jasmine.core.ui.PendingEffect
import com.jasmine.core.ui.decideEffectEnqueue
import com.jasmine.core.ui.recoverBlockedActions
import com.jasmine.feature.agent.AgentSlot
import com.jasmine.feature.home.HomeDeepLinks
import com.jasmine.feature.home.homeGraph
import kotlinx.coroutines.flow.Flow

internal fun NavGraphBuilder.compilePublicNavigationContracts() {
    homeGraph(agentSlot = { _ -> })
}

internal fun compileAgentSlot() {
    // Compose 运行时环境之外只用于编译公开 slot 契约签名
    @Suppress("UNUSED_VARIABLE")
    val reference: @Composable (androidx.compose.ui.Modifier) -> Unit = { AgentSlot(it) }
}

internal val publicRoutes = listOf(HomeDeepLinks.parse(HomeDeepLinks.ENTRY_URI))

internal fun compilePublicEffectContracts() {
    val pending = PendingEffect(1, "public.message", EffectKind.MESSAGE, "message")
    val decision = decideEffectEnqueue(emptyList(), emptyList(), pending)
    recoverBlockedActions(decision.effects, decision.blockedActions)
}

internal fun Flow<Int>.compilePublicFlowContract(
    mapError: (Exception) -> AppError,
) = asAppResult(mapError).resubscribeOnFailure()
