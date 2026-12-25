package com.jasmine.feature.agent

import com.jasmine.domain.model.ProviderConfig
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import uniffi.agent_ffi.AgentFfiException
import uniffi.agent_ffi.AgentRuntime
import uniffi.agent_ffi.FfiSessionListener
import uniffi.agent_ffi.SessionRequest
import javax.inject.Singleton

internal data class AgentModuleVersion(val id: String, val version: String)

internal data class AgentToolSpec(
    val name: String,
    val description: String,
    val parametersJson: String,
)

internal data class AgentPreviewData(
    val fingerprint: String,
    val formatVersion: Int,
    val assemblerVersion: String,
    val modules: List<AgentModuleVersion>,
    val tools: List<AgentToolSpec>,
    val permissions: List<String>,
    val tokenEstimate: Int,
    val promptCharCount: Int,
    val prompt: String,
    val loopMaxIterations: Int,
    val loopTermination: String,
    val modelProtocol: String?,
)

internal sealed interface AgentPreviewLoad {
    data class Ready(val preview: AgentPreviewData) : AgentPreviewLoad
    data class Failed(val code: String, val message: String) : AgentPreviewLoad
}

internal data class AgentSessionRequest(
    val prompt: String,
    val apiKey: String,
    val endpoint: String,
    val model: String,
    val sandboxRoot: String?,
)

internal interface AgentSessionListener {
    fun onTextDelta(text: String)
    fun onToolCall(name: String, arguments: String)
    fun onToolResult(name: String, output: String, truncated: Boolean, isError: Boolean)
    fun onError(code: String, message: String)
    fun onFinished()
}

internal interface AgentSessionHandle {
    fun cancel()
}

internal sealed interface AgentSessionStart {
    data class Started(val handle: AgentSessionHandle) : AgentSessionStart
    data class Failed(val code: String, val message: String) : AgentSessionStart
}

/** 运行期网关：隔离 UniFFI 生成代码，便于 ViewModel 测试与错误映射。 */
internal interface AgentRuntimeGateway {
    fun loadPreview(): AgentPreviewLoad
    fun startSession(
        request: AgentSessionRequest,
        listener: AgentSessionListener,
    ): AgentSessionStart
}

/** 由现有供应商配置的 baseUrl 推导 OpenAI 兼容 Chat Completions 端点。 */
internal fun chatCompletionsUrl(baseUrl: String): String {
    val base = baseUrl.trim().ifEmpty { ProviderConfig.DEFAULT_BASE_URL }.trimEnd('/')
    return if (base.endsWith("/chat/completions")) base else "$base/chat/completions"
}

internal class FfiAgentRuntimeGateway : AgentRuntimeGateway {
    private val holder by lazy { createRuntime() }

    private class RuntimeHolder(
        val runtime: AgentRuntime?,
        val errorCode: String?,
        val errorMessage: String?,
    )

    private fun createRuntime(): RuntimeHolder = try {
        RuntimeHolder(AgentRuntime(), null, null)
    } catch (error: AgentFfiException) {
        RuntimeHolder(null, ffiErrorCode(error), ffiErrorDetail(error))
    } catch (error: LinkageError) {
        RuntimeHolder(null, "E_NATIVE_LIBRARY", error.message.orEmpty())
    }

    override fun loadPreview(): AgentPreviewLoad {
        val runtime = holder.runtime ?: return holder.toPreviewFailure()
        return try {
            val preview = runtime.preview()
            AgentPreviewLoad.Ready(
                AgentPreviewData(
                    fingerprint = preview.fingerprint,
                    formatVersion = preview.formatVersion.toInt(),
                    assemblerVersion = preview.assemblerVersion,
                    modules = preview.modules.map { AgentModuleVersion(id = it.id, version = it.version) },
                    tools = preview.tools.map {
                        AgentToolSpec(
                            name = it.name,
                            description = it.description,
                            parametersJson = it.parametersJson,
                        )
                    },
                    permissions = preview.permissions,
                    tokenEstimate = preview.tokenEstimate.toInt(),
                    promptCharCount = preview.promptCharCount.toInt(),
                    prompt = preview.prompt,
                    loopMaxIterations = preview.loopMaxIterations.toInt(),
                    loopTermination = preview.loopTermination,
                    modelProtocol = preview.modelProtocol,
                ),
            )
        } catch (error: AgentFfiException) {
            AgentPreviewLoad.Failed(ffiErrorCode(error), ffiErrorDetail(error))
        } catch (error: LinkageError) {
            AgentPreviewLoad.Failed("E_NATIVE_LIBRARY", error.message.orEmpty())
        }
    }

    override fun startSession(
        request: AgentSessionRequest,
        listener: AgentSessionListener,
    ): AgentSessionStart {
        val runtime = holder.runtime ?: return holder.toSessionFailure()
        val ffiListener = object : FfiSessionListener {
            override fun onTextDelta(text: String) {
                listener.onTextDelta(text)
            }

            override fun onToolCall(name: String, arguments: String) {
                listener.onToolCall(name, arguments)
            }

            override fun onToolResult(
                name: String,
                output: String,
                truncated: Boolean,
                isError: Boolean,
            ) {
                listener.onToolResult(name, output, truncated, isError)
            }

            override fun onError(code: String, message: String) {
                listener.onError(code, message)
            }

            override fun onFinished() {
                listener.onFinished()
            }
        }
        return try {
            val handle = runtime.startSession(
                SessionRequest(
                    prompt = request.prompt,
                    apiKey = request.apiKey,
                    endpoint = request.endpoint.ifBlank { null },
                    model = request.model.ifBlank { null },
                    sandboxRoot = request.sandboxRoot,
                ),
                ffiListener,
            )
            AgentSessionStart.Started(
                object : AgentSessionHandle {
                    override fun cancel() {
                        handle.cancel()
                    }
                },
            )
        } catch (error: AgentFfiException) {
            AgentSessionStart.Failed(ffiErrorCode(error), ffiErrorDetail(error))
        } catch (error: LinkageError) {
            AgentSessionStart.Failed("E_NATIVE_LIBRARY", error.message.orEmpty())
        }
    }

    private fun RuntimeHolder.toPreviewFailure(): AgentPreviewLoad = AgentPreviewLoad.Failed(
        code = errorCode ?: "E_RUNTIME",
        message = errorMessage.orEmpty(),
    )

    private fun RuntimeHolder.toSessionFailure(): AgentSessionStart = AgentSessionStart.Failed(
        code = errorCode ?: "E_RUNTIME",
        message = errorMessage.orEmpty(),
    )

    private fun ffiErrorCode(error: AgentFfiException): String = when (error) {
        is AgentFfiException.Init -> error.code
        is AgentFfiException.Session -> error.code
    }

    private fun ffiErrorDetail(error: AgentFfiException): String = when (error) {
        is AgentFfiException.Init -> error.detail
        is AgentFfiException.Session -> error.detail
    }
}

@Module
@InstallIn(SingletonComponent::class)
internal object AgentRuntimeModule {
    @Provides
    @Singleton
    fun provideAgentRuntimeGateway(): AgentRuntimeGateway = FfiAgentRuntimeGateway()
}
