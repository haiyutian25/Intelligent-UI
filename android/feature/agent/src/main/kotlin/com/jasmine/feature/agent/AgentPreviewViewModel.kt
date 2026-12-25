package com.jasmine.feature.agent

import androidx.lifecycle.ViewModel
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import javax.inject.Inject

/** 装配预览 ViewModel：一次性读取内嵌装配产物，无运行时装配开销。 */
@HiltViewModel
internal class AgentPreviewViewModel @Inject constructor(
    runtimeGateway: AgentRuntimeGateway,
) : ViewModel() {
    private val _uiState = MutableStateFlow(AgentPreviewUiState())
    val uiState: StateFlow<AgentPreviewUiState> = _uiState.asStateFlow()

    init {
        when (val result = runtimeGateway.loadPreview()) {
            is AgentPreviewLoad.Ready -> _uiState.update { it.copy(preview = result.preview) }
            is AgentPreviewLoad.Failed -> _uiState.update {
                it.copy(errorCode = result.code, errorMessage = result.message)
            }
        }
    }
}
