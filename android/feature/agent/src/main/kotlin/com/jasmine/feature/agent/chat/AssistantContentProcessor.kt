package com.jasmine.feature.agent.chat

import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement

/**
 * 把 assistant 原始混合文本处理成展示分段：
 * Markdown / JSON / 通用代码块 / 已编译的 NSH 动态界面。
 *
 * 流式中间态编译失败时保留同一分段上一次成功编译的 JS，避免界面闪烁或回退；
 * 最终态编译失败则给出明确错误，交给上层显示编译失败卡片。
 */
internal object AssistantContentProcessor {
    private val prettyJson = Json {
        prettyPrint = true
        prettyPrintIndent = "  "
    }

    fun process(
        messageId: Long,
        raw: String,
        previous: List<ChatSegment> = emptyList(),
        complete: Boolean,
    ): List<ChatSegment> {
        val parsed = MixedContentParser.parse(raw)
        return parsed.mapIndexed { index, segment ->
            val id = "m$messageId-b$index"
            when (segment.kind) {
                MixedSegmentKind.MARKDOWN -> ChatSegment.Markdown(
                    id = id,
                    text = segment.content,
                )

                MixedSegmentKind.JSON -> buildJsonSegment(id, segment.content, complete)

                MixedSegmentKind.CODE -> ChatSegment.Code(
                    id = id,
                    language = segment.language ?: "text",
                    text = segment.content,
                    complete = complete && segment.complete,
                )

                MixedSegmentKind.NSH -> buildNshSegment(id, segment.content, complete, previous)
            }
        }
    }

    private fun buildJsonSegment(id: String, content: String, complete: Boolean): ChatSegment.Json {
        if (content.isBlank()) {
            return ChatSegment.Json(id = id, text = content, pretty = null, error = null, complete = complete)
        }
        return try {
            val element = Json.parseToJsonElement(content)
            val pretty = prettyJson.encodeToString(JsonElement.serializer(), element)
            ChatSegment.Json(id = id, text = content, pretty = pretty, error = null, complete = complete)
        } catch (error: Exception) {
            if (error is CancellationException) throw error
            ChatSegment.Json(
                id = id,
                text = content,
                pretty = null,
                error = if (complete) "JSON 格式错误：${error.message ?: "无法解析"}" else null,
                complete = complete,
            )
        }
    }

    private fun buildNshSegment(
        id: String,
        source: String,
        complete: Boolean,
        previous: List<ChatSegment>,
    ): ChatSegment.Nsh {
        val previousNsh = previous.firstOrNull { it.id == id && it is ChatSegment.Nsh } as? ChatSegment.Nsh
        return when (val result = TsxUiCompiler.compile(source, allowAutoClose = !complete)) {
            is UiCompileResult.Success -> ChatSegment.Nsh(
                id = id,
                source = source,
                js = result.js,
                error = null,
                complete = complete,
            )

            is UiCompileResult.Failure -> when {
                !complete && previousNsh?.js != null -> ChatSegment.Nsh(
                    id = id,
                    source = source,
                    js = previousNsh.js,
                    error = null,
                    complete = false,
                )

                complete -> ChatSegment.Nsh(
                    id = id,
                    source = source,
                    js = null,
                    error = result.message,
                    complete = true,
                )

                else -> ChatSegment.Nsh(
                    id = id,
                    source = source,
                    js = null,
                    error = null,
                    complete = false,
                )
            }
        }
    }
}
