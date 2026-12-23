package com.jasmine.feature.agent.chat

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TsxUiCompilerTest {
    @Test
    fun compilesDilPrimitiveAndRestoredComponentFragment() {
        val source = """
            <card gap={2}>
              <title size="lg">今日任务</title>
              <ChecklistWidget
                sections={[
                  { name: "任务", items: ["需求分析", "界面设计", "功能测试"] }
                ]}
              />
              <row gap={2} align="center">
                <text>完成度：80%</text>
                <badge>进行中</badge>
              </row>
              <button onClick={() => GenUI.issueNewTurn("继续")}>添加任务</button>
            </card>
        """.trimIndent()

        val result = TsxUiCompiler.compile(source)
        assertTrue(result is UiCompileResult.Success)
        val js = (result as UiCompileResult.Success).program
        assertTrue(js.contains("__ui(\"card\", { \"gap\": (2) }"))
        assertTrue(js.contains("__ui(\"ChecklistWidget\", { \"sections\": ([") )
        assertTrue(js.contains("__ui(\"title\", { \"size\": \"lg\" }, \"今日任务\")"))
        assertTrue(js.contains("\"onClick\": (() => GenUI.issueNewTurn(\"继续\"))"))
        // 编译产物只包含模型程序体；DIL 运行时与 Sval 解释器常驻外层 NSH bundle
        assertTrue(js.trimEnd().endsWith(");"))
        assertFalse(js.contains("import "))
        assertFalse(js.contains("__dilInstances"))
        assertFalse(js.contains("nsh:rt"))
        assertFalse(js.contains("mount("))
        // 新 DIL 运行时直接接收原始值，不再为属性/子表达式包一层 accessor 函数
        assertFalse(js.contains("\"gap\": () =>"))
        assertFalse(js.contains("function __Checkbox("))
        assertFalse(js.contains("function __Chart("))
    }

    @Test
    fun supportsDilHookFunctionComponentsAndEvents() {
        val source = """
            function Counter() {
              const [count, setCount] = DIL.useState(0);
              return (
                <row gap={1} align="center">
                  <text>{count}</text>
                  <button onClick={() => setCount(count + 1)}>加一</button>
                </row>
              );
            }
            return <Counter />;
        """.trimIndent()

        val result = TsxUiCompiler.compile(source)
        assertTrue(result is UiCompileResult.Success)
        val js = (result as UiCompileResult.Success).program
        assertTrue(js.contains("function Counter() {"))
        assertTrue(js.contains("const [count, setCount] = DIL.useState(0);"))
        assertTrue(js.contains("\"onClick\": (() => setCount(count + 1))"))
        assertTrue(js.contains("__ui(\"row\", { \"gap\": (1), \"align\": \"center\" }"))
        assertTrue(js.contains("__ui((typeof Counter !== \"undefined\" ? Counter : \"Counter\"), {  })"))
    }

    @Test
    fun supportsReturnStatementAndNestedComponents() {
        val source = """
            function BadgeRow() {
              return <row><text>子组件</text></row>;
            }
            return <col><BadgeRow /></col>;
        """.trimIndent()

        val result = TsxUiCompiler.compile(source)
        assertTrue(result is UiCompileResult.Success)
        val js = (result as UiCompileResult.Success).program
        assertTrue(js.contains("function BadgeRow() {"))
        assertTrue(js.contains("return __ui(\"row\""))
        assertTrue(js.contains("return __ui(\"col\""))
        assertTrue(js.contains("__ui((typeof BadgeRow !== \"undefined\" ? BadgeRow : \"BadgeRow\"), {  })"))
    }

    @Test
    fun autoClosesIncompleteStreamingTagsButRejectsBrokenAttribute() {
        val streaming = "<card gap={2}><text>流式"
        val ok = TsxUiCompiler.compile(streaming)
        assertTrue(ok is UiCompileResult.Success)
        assertTrue((ok as UiCompileResult.Success).program.contains("__ui(\"card\""))

        val broken = "<card title=\"未闭合"
        val failed = TsxUiCompiler.compile(broken)
        assertTrue(failed is UiCompileResult.Failure)
        assertTrue((failed as UiCompileResult.Failure).message.contains("字符串属性未闭合"))
    }

    @Test
    fun rejectsImportExportAndMissingExpression() {
        val importResult = TsxUiCompiler.compile("import { CodeBlock } from \"dil\";\n<CodeBlock />")
        assertTrue(importResult is UiCompileResult.Failure)
        assertTrue((importResult as UiCompileResult.Failure).message.contains("不支持 import/export"))

        val missing = TsxUiCompiler.compile("const x = DIL.useState(0);")
        assertTrue(missing is UiCompileResult.Failure)
        assertTrue((missing as UiCompileResult.Failure).message.contains("JSX 表达式"))
    }

    @Test
    fun processorKeepsPreviousCompiledJsDuringStreamingFailure() {
        val first = AssistantContentProcessor.process(
            messageId = 9L,
            raw = "```nsh\n<card><text>流式</text>\n```",
            previous = emptyList(),
            complete = false,
        )
        val firstNsh = first.single() as ChatSegment.Nsh
        assertNotNull(firstNsh.program)

        val streamingBroken = AssistantContentProcessor.process(
            messageId = 9L,
            raw = "```nsh\n<card><text>流式</text><text>{count</card>",
            previous = first,
            complete = false,
        )
        val brokenNsh = streamingBroken.single() as ChatSegment.Nsh
        assertEquals(firstNsh.program, brokenNsh.program)
        assertNull(brokenNsh.error)

        val finalBroken = AssistantContentProcessor.process(
            messageId = 9L,
            raw = "```nsh\n<card>\n```",
            previous = streamingBroken,
            complete = true,
        )
        val finalNsh = finalBroken.single() as ChatSegment.Nsh
        assertNull(finalNsh.program)
        assertNotNull(finalNsh.error)
        assertTrue(finalNsh.complete)
    }

    @Test
    fun processorFormatsJsonAndMarksErrorsOnlyWhenComplete() {
        val streaming = AssistantContentProcessor.process(
            messageId = 5L,
            raw = "```json\n{\"a\": 1",
            complete = false,
        )
        val streamingJson = streaming.single() as ChatSegment.Json
        assertNull(streamingJson.pretty)
        assertNull(streamingJson.error)
        assertFalse(streamingJson.complete)

        val completed = AssistantContentProcessor.process(
            messageId = 5L,
            raw = "```json\n{\"a\": 1}\n```",
            complete = true,
        )
        val completedJson = completed.single() as ChatSegment.Json
        assertTrue(completedJson.pretty!!.contains("\"a\": 1"))
        assertNull(completedJson.error)

        val invalid = AssistantContentProcessor.process(
            messageId = 5L,
            raw = "```json\n{a: }\n```",
            complete = true,
        )
        val invalidJson = invalid.single() as ChatSegment.Json
        assertNotNull(invalidJson.error)
        assertTrue(invalidJson.error!!.contains("JSON 格式错误"))
    }
}
