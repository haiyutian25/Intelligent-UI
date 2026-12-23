package com.jasmine.feature.agent.chat

import kotlinx.coroutines.CancellationException

internal sealed interface UiCompileResult {
    data class Success(val program: String) : UiCompileResult
    data class Failure(val message: String) : UiCompileResult
}

private class TsxCompileException(message: String) : Exception(message)

/**
 * 本地 TSX → DIL 程序编译器。
 *
 * 只输出模型 TSX 对应的函数体程序（`return (...)`），不内嵌 DIL 运行时；
 * 程序由外层聊天 NSH VM 内的 Sval 解释器执行，渲染时直接复用外层 DIL 运行时，
 * 不再为每个动态块创建独立 NSH/QuickJS，也不需要反复重载 bundle。
 *
 * 支持模型在同一条回复中混合输出的 ```nsh 代码块：
 * - 一个 JSX 片段，或若干 JS 声明/函数后跟最终 JSX 表达式；
 * - DIL 底层标签与 51 个通用交互/展示组件；
 * - 流式中间态允许未闭合标签自动补全，表达式不完整时报错并由上层保留上一次成功结果。
 */
internal object TsxUiCompiler {
    fun compile(source: String, allowAutoClose: Boolean = true): UiCompileResult {
        val trimmed = source.trim().removePrefix("\uFEFF")
        if (trimmed.isBlank()) return UiCompileResult.Failure("动态界面为空")
        return try {
            val statements = TopLevelSplitter.split(trimmed)
            if (statements.isEmpty()) return UiCompileResult.Failure("动态界面为空")
            val body = StringBuilder()
            val lastIndex = statements.lastIndex
            for (index in 0 until lastIndex) {
                val statement = statements[index].trim()
                if (statement.isEmpty()) continue
                rejectModuleSyntax(statement)
                body.append(JsxTransformer.transform(statement, allowAutoClose)).append('\n')
            }
            val last = statements[lastIndex].trim()
            rejectModuleSyntax(last)
            val lastCompiled = JsxTransformer.transform(last, allowAutoClose).trim()
            val lastKeyword = firstWord(last)
            if (lastKeyword == "return") {
                body.append(lastCompiled)
                if (!lastCompiled.endsWith(";") && !lastCompiled.endsWith("}")) body.append(';')
            } else if (lastKeyword == "throw") {
                body.append(lastCompiled)
            } else if (isStatementKeyword(lastKeyword)) {
                return UiCompileResult.Failure("动态界面需要以 JSX 表达式结尾（或使用 return 返回 JSX）")
            } else {
                val expression = lastCompiled.removeSuffix(";").trimEnd()
                if (expression.isBlank()) return UiCompileResult.Failure("动态界面缺少 JSX 表达式")
                body.append("return (").append(expression).append(");")
            }
            val js = buildString {
                append(body)
            }
            UiCompileResult.Success(js)
        } catch (error: TsxCompileException) {
            UiCompileResult.Failure(error.message ?: "TSX 编译失败")
        } catch (error: Exception) {
            if (error is CancellationException) throw error
            UiCompileResult.Failure("TSX 编译失败：${error.message ?: error.javaClass.simpleName}")
        }
    }

    private fun rejectModuleSyntax(statement: String) {
        val word = firstWord(statement)
        if (word == "import" || word == "export") {
            throw TsxCompileException("动态界面不支持 import/export，请直接使用内置组件与 NSH 运行时 API")
        }
    }

    private fun firstWord(text: String): String {
        var index = 0
        while (index < text.length && text[index].isWhitespace()) index++
        val start = index
        while (index < text.length && (text[index].isLetterOrDigit() || text[index] == '_' || text[index] == '$')) {
            index++
        }
        return text.substring(start, index)
    }

    private fun isStatementKeyword(word: String): Boolean = word in setOf(
        "const", "let", "var", "function", "class", "if", "for", "while", "switch", "try", "do",
    )
}

private object TopLevelSplitter {
    fun split(source: String): List<String> {
        val result = mutableListOf<String>()
        var index = 0
        var statementStart = 0
        var parenDepth = 0
        var bracketDepth = 0
        var braceDepth = 0
        val length = source.length

        fun atTopLevel() = parenDepth == 0 && bracketDepth == 0 && braceDepth == 0

        while (index < length) {
            val ch = source[index]
            when {
                ch == '\'' || ch == '"' -> {
                    index = skipQuoted(source, index, ch)
                }
                ch == '`' -> {
                    index = skipTemplate(source, index)
                }
                ch == '/' && index + 1 < length && source[index + 1] == '/' -> {
                    index = skipLineComment(source, index)
                }
                ch == '/' && index + 1 < length && source[index + 1] == '*' -> {
                    index = skipBlockComment(source, index)
                }
                ch == '<' && JsxSyntax.looksLikeJsxStart(
                    source = source,
                    pos = index,
                    statementStart = source.substring(statementStart, index).isBlank(),
                ) -> {
                    val parser = JsxParser(source, index, allowAutoClose = true)
                    parser.parseElement(transform = false)
                    index = parser.pos
                }
                ch == '(' -> {
                    parenDepth++
                    index++
                }
                ch == ')' -> {
                    if (parenDepth > 0) parenDepth--
                    index++
                }
                ch == '[' -> {
                    bracketDepth++
                    index++
                }
                ch == ']' -> {
                    if (bracketDepth > 0) bracketDepth--
                    index++
                }
                ch == '{' -> {
                    braceDepth++
                    index++
                }
                ch == '}' -> {
                    if (braceDepth > 0) braceDepth--
                    index++
                }
                ch == ';' && atTopLevel() -> {
                    val statement = source.substring(statementStart, index + 1).trim()
                    if (statement.isNotEmpty()) result += statement
                    index++
                    statementStart = index
                }
                ch == '\n' && atTopLevel() -> {
                    val next = skipWhitespaceAndNewlines(source, index + 1)
                    val current = source.substring(statementStart, index).trim()
                    val nextIsJsx = next < length &&
                        source[next] == '<' &&
                        JsxSyntax.looksLikeTagStart(source, next) &&
                        canEndStatementBefore(current, nextCharIsJsx = true)
                    val nextIsDeclaration = next < length &&
                        isDeclarationAt(source, next) &&
                        canEndStatementBefore(current, nextCharIsJsx = false)
                    val nextIsStatement = next < length &&
                        current.trimEnd().endsWith("}") &&
                        isStatementKeywordAt(source, next) &&
                        canEndStatementBefore(current, nextCharIsJsx = false)
                    if ((nextIsJsx || nextIsDeclaration || nextIsStatement) && current.isNotEmpty()) {
                        result += current
                        index = next
                        statementStart = next
                    } else {
                        index++
                    }
                }
                else -> index++
            }
        }
        val tail = source.substring(statementStart).trim()
        if (tail.isNotEmpty()) result += tail
        return result
    }

    private fun isDeclarationAt(source: String, index: Int): Boolean {
        val keywords = listOf("const", "let", "var", "function", "class")
        return matchesKeywordAt(source, index, keywords)
    }

    private fun isStatementKeywordAt(source: String, index: Int): Boolean {
        val keywords = listOf("return", "const", "let", "var", "function", "class", "if", "for", "while", "switch", "try", "throw")
        return matchesKeywordAt(source, index, keywords)
    }

    private fun matchesKeywordAt(source: String, index: Int, keywords: List<String>): Boolean {
        for (keyword in keywords) {
            if (source.startsWith(keyword, index)) {
                val end = index + keyword.length
                if (end >= source.length || !(source[end].isLetterOrDigit() || source[end] == '_' || source[end] == '$')) {
                    return true
                }
            }
        }
        return false
    }

    private fun canEndStatementBefore(current: String, nextCharIsJsx: Boolean): Boolean {
        if (current.isEmpty()) return false
        val trimmed = current.trimEnd()
        if (trimmed.isEmpty()) return false
        val last = trimmed.last()
        val operatorEndings = setOf('=', '+', '-', '*', '/', '%', '&', '|', '!', '?', ':', ',', '.', '(', '[', '{', '<', '>', '^', '~')
        if (last in operatorEndings) return false
        val lastTwo = if (trimmed.length >= 2) trimmed.substring(trimmed.length - 2) else ""
        if (lastTwo == "&&" || lastTwo == "||" || lastTwo == "??") return false
        if (Regex("(?:^|[^A-Za-z0-9_$])(return|throw|case|yield|await|new|typeof|void|delete|else|do|in|of)\\s*$").containsMatchIn(trimmed)) {
            return false
        }
        if (nextCharIsJsx) return true
        return true
    }
}

private object JsxSyntax {
    private val jsxStartOperators = setOf(
        '(', '[', '{', ':', ';', ',', '=', '!', '?', '&', '|', '+', '-', '*', '%', '^', '~', '>', '<',
    )
    private val expressionKeywords = setOf(
        "return", "case", "throw", "yield", "await", "else", "do", "typeof", "void", "delete", "in", "of",
    )
    private val builtinTags = setOf(
        "ActionButton", "ArticlePreview", "AskUserDetails", "AskUserFiles", "AskUserLocation",
        "AskUserLocationV2", "AskUserLocationV2Bidi", "Bento", "ChecklistWidget", "Citation", "Cite",
        "CodeBlock", "CodeCite", "CopyWordsWidget", "CoTToolGroup", "CreateInteractivePoll",
        "DisableReplyAutocorrect", "DotCarousel", "DotList", "ExampleServerActionButton", "FileCite",
        "FileNavList", "FocusResponse", "InternalPartnerAppWidget", "Link", "LinkCard", "MemoryCite",
        "MessageReaction", "MultipleChoiceBlockV2", "OpenaiWidget", "OpenDetailWidget",
        "OpGenuiResolvedComponentBoundary", "PlacesMetadataBar", "Plot", "PromptChecklist",
        "PulseExpansionCard", "PushDripSeriesIntro", "Rating", "SharedActivityPlanner", "SidebarFactTable",
        "SidebarPeopleAlsoAsk", "StopPushDripSeries", "SupportCaseList", "SupportCaseReview", "TabGroup",
        "TabbedSectionWidget", "TaskAutopauseCard", "TaskExpansionCard", "VisualCardCarouselWidget",
        "WebLinksCarousel", "WritingBlock",
        "animate", "animate-group", "animate-item", "badge", "blockquote", "bold", "box", "bubble",
        "button", "caption", "card", "carousel", "carousel-item", "checkbox", "citation-pill", "code",
        "col", "divider", "excerpt", "favicon", "grid", "grid-item", "icon", "image", "input", "italic",
        "label", "link", "loading", "loading-block", "loading-indicator", "path", "plot-overlay",
        "plot-surface", "plot-tooltip", "popover", "popover-content", "popover-trigger", "pressable",
        "radio", "radio-group", "row", "spacer", "svg", "table", "table-cell", "table-row",
        "table-section", "text", "text-only-markdown", "textarea", "title", "tooltip", "transition",
    )
    private val intrinsicAliases = mapOf(
        "div" to "box",
        "section" to "box",
        "main" to "box",
        "header" to "box",
        "footer" to "box",
        "span" to "text",
        "p" to "text",
        "label" to "label",
        "strong" to "bold",
        "em" to "italic",
        "h1" to "title",
        "h2" to "title",
        "h3" to "title",
        "h4" to "title",
        "h5" to "title",
        "h6" to "title",
    )

    fun looksLikeTagStart(source: String, pos: Int): Boolean {
        if (pos >= source.length || source[pos] != '<') return false
        val next = source.getOrNull(pos + 1) ?: return false
        return next == '>' || next.isLetter() || next == '_' || next == '$'
    }

    fun looksLikeJsxStart(source: String, pos: Int, statementStart: Boolean): Boolean {
        if (!looksLikeTagStart(source, pos)) return false
        if (statementStart) return true
        var before = pos - 1
        while (before >= 0 && source[before].isWhitespace()) before--
        if (before < 0) return true
        val prev = source[before]
        if (prev in jsxStartOperators) return true
        val wordStart = findWordStart(source, before)
        val word = source.substring(wordStart, before + 1)
        if (word in expressionKeywords) return true
        val between = source.substring(before + 1, pos)
        if (between.contains('\n') && between.isBlank()) {
            val prevIsValueEnd = prev.isLetterOrDigit() || prev == ')' || prev == ']' || prev == '}' || prev == '"' || prev == '\'' || prev == '`'
            return !prevIsValueEnd || word in expressionKeywords
        }
        return false
    }

    private fun findWordStart(source: String, end: Int): Int {
        var index = end
        while (index > 0 && (source[index - 1].isLetterOrDigit() || source[index - 1] == '_' || source[index - 1] == '$')) index--
        return index
    }

    fun isBuiltinTag(tag: String): Boolean = tag in builtinTags
    fun aliasForTag(tag: String): String? = intrinsicAliases[tag]
}

private class JsxParser(
    private val source: String,
    start: Int,
    private val allowAutoClose: Boolean = true,
) {
    var pos: Int = start
    private val length = source.length

    fun parseElement(transform: Boolean): String {
        val startPos = pos
        expect('<')
        val fragment = pos < length && source[pos] == '>'
        val tag: String
        if (fragment) {
            tag = ""
            pos++
        } else {
            tag = readTagName()
            if (tag.isEmpty()) fail("缺少组件名")
        }
        val attributes = mutableListOf<Attribute>()
        var selfClosing = false
        while (true) {
            skipWhitespace()
            if (pos >= length) fail("标签 <$tag> 尚未闭合")
            if (source[pos] == '/' && pos + 1 < length && source[pos + 1] == '>') {
                selfClosing = true
                pos += 2
                break
            }
            if (source[pos] == '>') {
                pos++
                break
            }
            if (source[pos] == '{') {
                val spread = readBraceExpression(transform)
                if (spread.isNotBlank()) attributes += Attribute.Spread(spread)
                continue
            }
            val name = readAttributeName()
            if (name.isEmpty()) fail("无法解析标签 <$tag> 的属性")
            skipWhitespace()
            if (pos < length && source[pos] == '=') {
                pos++
                skipWhitespace()
                if (pos >= length) fail("属性 $name 缺少值")
                when (val ch = source[pos]) {
                    '"', '\'' -> {
                        val value = readQuotedString(ch)
                        attributes += Attribute.Value(name, AttributeValue.StringValue(value))
                    }
                    '{' -> {
                        val expression = readBraceExpression(transform)
                        if (expression.isBlank()) fail("属性 $name 的表达式为空")
                        attributes += Attribute.Value(name, AttributeValue.Expression(expression))
                    }
                    else -> fail("属性 $name 的值格式不支持：$ch")
                }
            } else {
                attributes += Attribute.Value(name, AttributeValue.BooleanValue)
            }
        }

        val children = mutableListOf<Child>()
        if (!selfClosing) {
            var closed = false
            while (pos < length) {
                val ch = source[pos]
                if (ch == '<') {
                    if (pos + 1 < length && source[pos + 1] == '/') {
                        pos += 2
                        val closingName = if (fragment) {
                            if (pos < length && source[pos] == '>') {
                                pos++
                                ""
                            } else fail("Fragment 闭合标签格式错误")
                        } else {
                            val name = readTagName()
                            skipWhitespace()
                            if (pos >= length || source[pos] != '>') fail("闭合标签 </$name> 格式错误")
                            pos++
                            name
                        }
                        if (closingName != tag) {
                            fail("标签不匹配：<$tag> 与 </$closingName>")
                        }
                        closed = true
                        break
                    } else {
                        val childStart = pos
                        if (transform) {
                            val compiled = parseElement(transform = true)
                            children += Child.Element(compiled)
                        } else {
                            parseElement(transform = false)
                            if (pos <= childStart) fail("无法解析嵌套标签")
                        }
                    }
                } else if (ch == '{') {
                    val expression = readBraceExpression(transform)
                    if (transform) {
                        val cleaned = expression.trim()
                        if (cleaned.isNotEmpty() && !isCommentOnly(cleaned)) {
                            children += Child.Expression(cleaned)
                        }
                    }
                } else {
                    val textStart = pos
                    while (pos < length && source[pos] != '<' && source[pos] != '{') pos++
                    if (transform) {
                        val text = normalizeText(source.substring(textStart, pos))
                        if (text.isNotEmpty()) children += Child.Text(text)
                    }
                }
            }
            if (!closed) {
                if (!allowAutoClose) {
                    fail("标签 <$tag> 尚未闭合")
                }
                // 流式中间态：标签尚未闭合时自动补全，已完整的子节点仍可渲染。
                if (pos < length) fail("标签 <$tag> 未正确闭合")
            }
        }

        if (!transform) return ""
        return buildElement(startPos, tag, attributes, children, fragment)
    }

    private fun buildElement(
        startPos: Int,
        tag: String,
        attributes: List<Attribute>,
        children: List<Child>,
        fragment: Boolean,
    ): String {
        val tagExpression = when {
            fragment -> "\"Fragment\""
            JsxSyntax.isBuiltinTag(tag) -> "\"$tag\""
            else -> {
                val alias = JsxSyntax.aliasForTag(tag)
                if (alias != null) {
                    "\"$alias\""
                } else if (tag.matches(Regex("[A-Za-z_\$][A-Za-z0-9_\$]*"))) {
                    "(typeof $tag !== \"undefined\" ? $tag : \"$tag\")"
                } else {
                    "\"$tag\""
                }
            }
        }
        val props = StringBuilder()
        var firstProp = true
        fun appendProp(text: String) {
            if (!firstProp) props.append(", ")
            props.append(text)
            firstProp = false
        }
        attributes.forEach { attribute ->
            when (attribute) {
                is Attribute.Spread -> appendProp("...(${attribute.expression})")
                is Attribute.Value -> {
                    val key = jsString(attribute.name)
                    val value = when (val value = attribute.value) {
                        AttributeValue.BooleanValue -> "true"
                        is AttributeValue.StringValue -> jsString(value.value)
                        is AttributeValue.Expression -> "(${value.expression})"
                    }
                    appendProp("$key: $value")
                }
            }
        }
        val call = StringBuilder("__ui(").append(tagExpression).append(", { ").append(props).append(" }")
        children.forEach { child ->
            val text = when (child) {
                is Child.Text -> jsString(child.text)
                is Child.Expression -> "(${child.expression})"
                is Child.Element -> child.code
            }
            call.append(", ").append(text)
        }
        call.append(")")
        return call.toString()
    }

    private fun isEventProp(name: String): Boolean =
        (name.startsWith("on") && name.length > 2 && name[2].isUpperCase()) || name == "ref" || name == "key"

    private fun readTagName(): String {
        val start = pos
        while (pos < length) {
            val ch = source[pos]
            if (ch.isLetterOrDigit() || ch == '_' || ch == '$' || ch == '.' || ch == '-' || ch == ':') pos++ else break
        }
        return source.substring(start, pos)
    }

    private fun readAttributeName(): String {
        val start = pos
        while (pos < length) {
            val ch = source[pos]
            if (ch.isLetterOrDigit() || ch == '_' || ch == '$' || ch == '-' || ch == ':' || ch == '.') pos++ else break
        }
        return source.substring(start, pos)
    }

    private fun readQuotedString(quote: Char): String {
        pos++
        val result = StringBuilder()
        while (pos < length) {
            val ch = source[pos]
            if (ch == '\\' && pos + 1 < length) {
                val next = source[pos + 1]
                result.append(
                    when (next) {
                        'n' -> '\n'
                        'r' -> '\r'
                        't' -> '\t'
                        else -> next
                    },
                )
                pos += 2
                continue
            }
            if (ch == quote) {
                pos++
                return decodeEntities(result.toString())
            }
            result.append(ch)
            pos++
        }
        fail("字符串属性未闭合")
        return ""
    }

    private fun readBraceExpression(transform: Boolean): String {
        expect('{')
        val start = pos
        var depth = 1
        while (pos < length) {
            val ch = source[pos]
            when {
                ch == '\'' || ch == '"' -> pos = skipQuoted(source, pos, ch)
                ch == '`' -> pos = skipTemplate(source, pos)
                ch == '/' && pos + 1 < length && source[pos + 1] == '/' -> pos = skipLineComment(source, pos)
                ch == '/' && pos + 1 < length && source[pos + 1] == '*' -> pos = skipBlockComment(source, pos)
                ch == '<' && JsxSyntax.looksLikeJsxStart(source, pos, statementStart = false) -> {
                    val parser = JsxParser(source, pos, allowAutoClose = allowAutoClose)
                    parser.parseElement(transform = false)
                    pos = parser.pos
                }
                ch == '{' -> {
                    depth++
                    pos++
                }
                ch == '}' -> {
                    depth--
                    if (depth == 0) {
                        val raw = source.substring(start, pos)
                        pos++
                        return if (transform) {
                            try {
                                JsxTransformer.transform(raw, allowAutoClose).trim()
                            } catch (error: TsxCompileException) {
                                throw error
                            }
                        } else {
                            raw
                        }
                    }
                    pos++
                }
                else -> pos++
            }
        }
        fail("{} 表达式未闭合")
        return ""
    }

    private fun normalizeText(raw: String): String {
        if (raw.isEmpty()) return ""
        val cleaned = raw.replace("\r\n", "\n").replace('\r', '\n')
        if (!cleaned.contains('\n')) {
            val collapsed = cleaned.replace(Regex("[ \\t]+"), " ")
            return decodeEntities(collapsed).takeIf { it.isNotBlank() }?.let { text ->
                if (text == " ") "" else text
            }.orEmpty()
        }
        val parts = cleaned.split('\n').map { it.trim() }.filter { it.isNotEmpty() }
        return decodeEntities(parts.joinToString(" "))
    }

    private fun isCommentOnly(text: String): Boolean {
        val trimmed = text.trim()
        return (trimmed.startsWith("/*") && trimmed.endsWith("*/")) ||
            trimmed.lines().all { line -> line.trim().let { it.isEmpty() || it.startsWith("//") } }
    }

    private fun skipWhitespace() {
        while (pos < length && source[pos].isWhitespace()) pos++
    }

    private fun expect(ch: Char) {
        if (pos >= length || source[pos] != ch) {
            if (ch == '{') fail("{} 表达式未闭合")
            fail("期望 '$ch'")
        }
        pos++
    }

    private fun fail(message: String): Nothing {
        throw TsxCompileException("$message（${positionLabel(pos)}）")
    }

    private fun positionLabel(at: Int): String {
        var line = 1
        var column = 1
        var index = 0
        while (index < at && index < length) {
            if (source[index] == '\n') {
                line++
                column = 1
            } else {
                column++
            }
            index++
        }
        return "第 $line 行第 $column 列"
    }

    private sealed interface Attribute {
        data class Spread(val expression: String) : Attribute
        data class Value(val name: String, val value: AttributeValue) : Attribute
    }

    private sealed interface AttributeValue {
        data object BooleanValue : AttributeValue
        data class StringValue(val value: String) : AttributeValue
        data class Expression(val expression: String) : AttributeValue
    }

    private sealed interface Child {
        data class Text(val text: String) : Child
        data class Expression(val expression: String) : Child
        data class Element(val code: String) : Child
    }
}

private object JsxTransformer {
    fun transform(code: String, allowAutoClose: Boolean = true): String {
        val result = StringBuilder()
        var index = 0
        val length = code.length
        while (index < length) {
            val ch = code[index]
            when {
                ch == '\'' || ch == '"' -> {
                    val end = skipQuoted(code, index, ch)
                    result.append(code, index, end)
                    index = end
                }
                ch == '`' -> {
                    val end = skipTemplate(code, index)
                    result.append(code, index, end)
                    index = end
                }
                ch == '/' && index + 1 < length && code[index + 1] == '/' -> {
                    val end = skipLineComment(code, index)
                    result.append(code, index, end)
                    index = end
                }
                ch == '/' && index + 1 < length && code[index + 1] == '*' -> {
                    val end = skipBlockComment(code, index)
                    result.append(code, index, end)
                    index = end
                }
                ch == '<' && JsxSyntax.looksLikeJsxStart(
                    source = code,
                    pos = index,
                    statementStart = result.isBlank(),
                ) -> {
                    val parser = JsxParser(code, index, allowAutoClose = allowAutoClose)
                    val compiled = parser.parseElement(transform = true)
                    result.append(compiled)
                    index = parser.pos
                }
                else -> {
                    result.append(ch)
                    index++
                }
            }
        }
        return result.toString()
    }
}

private fun skipQuoted(source: String, start: Int, quote: Char): Int {
    var index = start + 1
    while (index < source.length) {
        val ch = source[index]
        if (ch == '\\' && index + 1 < source.length) {
            index += 2
            continue
        }
        if (ch == quote) return index + 1
        index++
    }
    return source.length
}

private fun skipTemplate(source: String, start: Int): Int {
    var index = start + 1
    while (index < source.length) {
        val ch = source[index]
        if (ch == '\\' && index + 1 < source.length) {
            index += 2
            continue
        }
        if (ch == '`') return index + 1
        index++
    }
    return source.length
}

private fun skipLineComment(source: String, start: Int): Int {
    var index = start + 2
    while (index < source.length && source[index] != '\n') index++
    return index
}

private fun skipBlockComment(source: String, start: Int): Int {
    var index = start + 2
    while (index + 1 < source.length) {
        if (source[index] == '*' && source[index + 1] == '/') return index + 2
        index++
    }
    return source.length
}

private fun skipWhitespaceAndNewlines(source: String, start: Int): Int {
    var index = start
    while (index < source.length && source[index].isWhitespace()) index++
    return index
}

private fun decodeEntities(text: String): String {
    if (!text.contains('&')) return text
    return text
        .replace("&nbsp;", " ")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&amp;", "&")
}

private fun jsString(value: String): String {
    val builder = StringBuilder("\"")
    value.forEach { ch ->
        when (ch) {
            '\\' -> builder.append("\\\\")
            '"' -> builder.append("\\\"")
            '\n' -> builder.append("\\n")
            '\r' -> builder.append("\\r")
            '\t' -> builder.append("\\t")
            '\b' -> builder.append("\\b")
            '\u000C' -> builder.append("\\f")
            else -> {
                if (ch.code < 0x20) {
                    builder.append("\\u").append(ch.code.toString(16).padStart(4, '0'))
                } else {
                    builder.append(ch)
                }
            }
        }
    }
    builder.append('"')
    return builder.toString()
}
