package com.jasmine.feature.agent

import com.jasmine.core.common.AppError
import com.jasmine.core.common.AppResult
import com.jasmine.core.common.IoDispatcher
import com.jasmine.domain.model.ProviderConfig
import com.jasmine.feature.agent.domain.AgentMessage
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit
import javax.inject.Inject
import javax.inject.Singleton

/**
 * 独立 :feature:agent 模块内的基础 Agent Loop：兼容 OpenAI Chat Completions 的 SSE 流式接口。
 *
 * 每轮把 system prompt + 历史消息发给兼容 OpenAI 的 /chat/completions，固定 `stream=true`，
 * 按 `data:` 事件解析 `choices[0].delta.content` 增量并实时通过 [onDelta] 回传；
 * 流内无有效文本时补一条空的 assistant + “请给出回答。” 再试，最多 3 轮。
 *
 * 缓存/同步策略：纯远程、无本地缓存；请求通过注入的 [ioDispatcher] 切到 IO，
 * 调用方无需关心线程。供应商配置由 :data 的 ProviderSettingsRepository 持久化，不在本类缓存。
 * 错误策略：配置、上游协议或流解析问题返回 Business 错误，网络异常返回带原因的 Business 错误，
 * 取消始终重新抛出，不吞掉 CancellationException。
 */
@Singleton
internal open class AgentLoop @Inject constructor(
    baseClient: OkHttpClient,
    private val json: Json,
    @IoDispatcher private val ioDispatcher: CoroutineDispatcher,
) {
    private val client: OkHttpClient = baseClient.newBuilder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .callTimeout(120, TimeUnit.SECONDS)
        .build()

    open suspend fun runTurn(
        config: ProviderConfig,
        history: List<AgentMessage>,
        onDelta: suspend (String) -> Unit = {},
    ): AppResult<String> = withContext(ioDispatcher) {
        val apiKey = config.apiKey.trim()
        if (apiKey.isEmpty()) {
            return@withContext AppResult.Failure(
                AppError.Business("PROVIDER_NOT_CONFIGURED", "尚未配置 API Key，请打开右上角「设置」→「供应商设置」填写。"),
            )
        }
        if (apiKey.any { it.code <= 0x20 || it.code >= 0x7f }) {
            return@withContext AppResult.Failure(
                AppError.Business("PROVIDER_BAD_KEY", "API Key 含有非法字符（仅支持可见 ASCII 字符），请到「供应商设置」中重新填写。"),
            )
        }
        val model = config.model.trim()
        if (model.isEmpty()) {
            return@withContext AppResult.Failure(
                AppError.Business("MODEL_NOT_CONFIGURED", "尚未配置模型名称，请到供应商设置中填写。"),
            )
        }
        val url = chatCompletionsUrl(config.baseUrl)
        val conversation = mutableListOf<JsonElement>()
        val systemPrompt = config.systemPrompt.trim()
        if (systemPrompt.isNotEmpty()) {
            conversation += buildJsonObject {
                put("role", "system")
                put("content", systemPrompt)
            }
        }
        history.forEach { message ->
            conversation += buildJsonObject {
                put("role", message.role.wire)
                put("content", message.content)
            }
        }

        for (step in 0 until MAX_AGENT_STEPS) {
            when (val result = requestStream(url, apiKey, model, conversation, onDelta)) {
                is AppResult.Success -> {
                    if (result.data.isNotBlank()) {
                        return@withContext result
                    }
                    conversation += buildJsonObject {
                        put("role", "assistant")
                        put("content", "")
                    }
                    conversation += buildJsonObject {
                        put("role", "user")
                        put("content", "请给出回答。")
                    }
                }

                is AppResult.Failure -> return@withContext result
            }
        }
        AppResult.Failure(
            AppError.Business(
                "AGENT_MAX_STEPS",
                "Agent Loop 超过最大轮数（$MAX_AGENT_STEPS），未得到有效回复。",
            ),
        )
    }

    private suspend fun requestStream(
        url: String,
        apiKey: String,
        model: String,
        messages: List<JsonElement>,
        onDelta: suspend (String) -> Unit,
    ): AppResult<String> {
        val payload = buildJsonObject {
            put("model", model)
            put("messages", JsonArray(messages))
            put("stream", true)
        }.toString()
        val request = try {
            Request.Builder()
                .url(url)
                .post(payload.toRequestBody(JSON_MEDIA_TYPE))
                .header("Authorization", "Bearer $apiKey")
                .header("Accept", "text/event-stream")
                .build()
        } catch (error: Exception) {
            return AppResult.Failure(
                AppError.Business(
                    "AGENT_BAD_REQUEST",
                    "构造请求失败：${error.message ?: error.javaClass.simpleName}",
                ),
            )
        }
        return try {
            client.newCall(request).execute().use { response ->
                val status = response.code
                if (status !in 200..299) {
                    val errorText = response.body?.string().orEmpty()
                    return AppResult.Failure(
                        AppError.Business(
                            "AGENT_HTTP_$status",
                            "接口返回 HTTP $status（$url）：${apiErrorDetail(errorText)}",
                        ),
                    )
                }
                val body = response.body ?: return AppResult.Failure(
                    AppError.Business("AGENT_BAD_STREAM", "接口没有返回响应体。"),
                )
                val contentType = response.header("Content-Type").orEmpty()
                val content = StringBuilder()
                val reasoning = StringBuilder()
                var sawSseData = false
                var failure: AppResult.Failure? = null

                body.byteStream().bufferedReader(Charsets.UTF_8).use { reader ->
                    while (true) {
                        val line = reader.readLine() ?: break
                        if (!line.startsWith("data:")) continue
                        sawSseData = true
                        val data = line.removePrefix("data:").trim()
                        if (data.isEmpty()) continue
                        if (data == "[DONE]") break

                        val eventObj = try {
                            json.parseToJsonElement(data) as? JsonObject
                        } catch (_: Exception) {
                            null
                        }
                        if (eventObj == null) {
                            failure = AppResult.Failure(
                                AppError.Business("AGENT_BAD_STREAM", "无法解析 SSE 数据：${snippet(data, 240)}"),
                            )
                            break
                        }
                        val errorMessage = eventObj["error"]?.let { element ->
                            ((element as? JsonObject)?.get("message") as? JsonPrimitive)?.contentOrNull
                                ?: (element as? JsonPrimitive)?.contentOrNull
                        }?.takeIf { it.isNotBlank() }
                        if (errorMessage != null) {
                            failure = AppResult.Failure(
                                AppError.Business("AGENT_STREAM_ERROR", "模型流返回错误：${snippet(errorMessage, 300)}"),
                            )
                            break
                        }
                        val choice = (eventObj["choices"] as? JsonArray)
                            ?.firstOrNull() as? JsonObject ?: continue
                        val delta = choice["delta"] as? JsonObject
                        val contentDelta = delta?.get("content").asStringOrNull().orEmpty()
                        if (contentDelta.isNotEmpty()) {
                            content.append(contentDelta)
                            onDelta(contentDelta)
                        }
                        val reasoningDelta = delta?.get("reasoning_content").asStringOrNull().orEmpty()
                        if (reasoningDelta.isNotEmpty()) {
                            reasoning.append(reasoningDelta)
                        }
                    }
                }

                failure?.let { return it }
                if (!sawSseData) {
                    return AppResult.Failure(
                        AppError.Business(
                            "AGENT_BAD_STREAM",
                            "接口未返回 SSE 流（Content-Type=$contentType）。",
                        ),
                    )
                }
                // 空响应交给 runTurn 的 Agent Loop 追加追问并重试
                val text = if (content.isNotBlank()) content.toString() else reasoning.toString()
                AppResult.Success(text)
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            AppResult.Failure(
                AppError.Business(
                    "AGENT_NETWORK",
                    "网络请求失败：${error.message ?: error.javaClass.simpleName}",
                ),
            )
        }
    }

    private fun chatCompletionsUrl(baseUrl: String): String {
        val base = (baseUrl.trim().ifEmpty { ProviderConfig.DEFAULT_BASE_URL }).trimEnd('/')
        return if (base.endsWith("/chat/completions")) base else "$base/chat/completions"
    }

    private fun JsonElement?.asStringOrNull(): String? = (this as? JsonPrimitive)?.contentOrNull

    private fun snippet(text: String, limit: Int): String {
        val trimmed = text.trim()
        return if (trimmed.length <= limit) trimmed else trimmed.take(limit) + "…"
    }

    private fun apiErrorDetail(text: String): String {
        val parsed = try {
            json.parseToJsonElement(text)
        } catch (_: Exception) {
            null
        }
        if (parsed is JsonObject) {
            val errorMessage = parsed["error"]?.let { element ->
                (element as? JsonObject)?.get("message")?.let { value ->
                    (value as? JsonPrimitive)?.contentOrNull
                }
            }?.takeIf { it.isNotBlank() }
            if (errorMessage != null) return snippet(errorMessage, 300)
            val message = parsed["message"]?.let { (it as? JsonPrimitive)?.contentOrNull }?.takeIf { it.isNotBlank() }
            if (message != null) return snippet(message, 300)
        }
        return snippet(text, 300)
    }

    private companion object {
        const val MAX_AGENT_STEPS = 3
        val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()
    }
}
