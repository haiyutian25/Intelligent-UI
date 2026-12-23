package com.jasmine.feature.agent.chat

internal enum class MixedSegmentKind { MARKDOWN, JSON, CODE, NSH }

internal data class ParsedMixedSegment(
    val kind: MixedSegmentKind,
    val content: String,
    val language: String? = null,
    val complete: Boolean = true,
)

/**
 * 解析模型回复中的混合流：
 * - 普通文本 → Markdown
 * - ```nsh / ```tsx / ```jsx → NSH TSX 动态界面
 * - ```json → JSON 数据块
 * - 其它围栏 → 通用代码块
 *
 * 同一份解析逻辑既用于流式中间态（允许未闭合围栏），也用于最终态（所有围栏已闭合）。
 */
internal object MixedContentParser {
    fun parse(raw: String): List<ParsedMixedSegment> {
        if (raw.isEmpty()) return emptyList()
        val lines = raw.split('\n')
        val result = mutableListOf<ParsedMixedSegment>()
        val markdown = StringBuilder()
        var index = 0

        fun flushMarkdown() {
            val text = markdown.toString().trim('\n', '\r', ' ', '\t')
            if (text.isNotBlank()) {
                result += ParsedMixedSegment(
                    kind = MixedSegmentKind.MARKDOWN,
                    content = text,
                    complete = true,
                )
            }
            markdown.setLength(0)
        }

        while (index < lines.size) {
            val open = FenceOpen.parse(lines[index])
            if (open == null) {
                if (markdown.isNotEmpty()) markdown.append('\n')
                markdown.append(lines[index].trimEnd('\r'))
                index++
                continue
            }

            flushMarkdown()
            val content = StringBuilder()
            var cursor = index + 1
            var closed = false
            while (cursor < lines.size) {
                val line = lines[cursor].trimEnd('\r')
                if (open.isClosedBy(line)) {
                    closed = true
                    break
                }
                if (content.isNotEmpty()) content.append('\n')
                content.append(line)
                cursor++
            }
            val language = open.language.trim().lowercase()
            val kind = when (language) {
                "nsh", "tsx", "jsx" -> MixedSegmentKind.NSH
                "json" -> MixedSegmentKind.JSON
                else -> MixedSegmentKind.CODE
            }
            result += ParsedMixedSegment(
                kind = kind,
                content = content.toString(),
                language = language.ifEmpty { null },
                complete = closed,
            )
            index = if (closed) cursor + 1 else cursor
        }
        flushMarkdown()
        return result
    }

    private data class FenceOpen(
        val marker: Char,
        val length: Int,
        val language: String,
    ) {
        fun isClosedBy(line: String): Boolean {
            val trimmed = line.trim()
            if (trimmed.length < length) return false
            if (trimmed.any { it != marker }) return false
            return true
        }

        companion object {
            fun parse(line: String): FenceOpen? {
                val trimmed = line.trimStart()
                if (trimmed.length < 3) return null
                val marker = trimmed[0]
                if (marker != '`' && marker != '~') return null
                var length = 0
                while (length < trimmed.length && trimmed[length] == marker) length++
                if (length < 3) return null
                val rest = trimmed.substring(length).trim()
                if (rest.contains('`')) return null
                return FenceOpen(marker = marker, length = length, language = rest)
            }
        }
    }
}
