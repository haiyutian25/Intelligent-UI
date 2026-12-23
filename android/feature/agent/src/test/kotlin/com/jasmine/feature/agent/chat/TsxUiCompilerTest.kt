package com.jasmine.feature.agent.chat

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TsxUiCompilerTest {
    @Test
    fun compilesUserExampleCardFragment() {
        val source = """
            <Card title="今日任务">
              <Progress value={80} />
              <Text>完成度：80%</Text>
              <Checkbox checked={true}>需求分析</Checkbox>
              <Checkbox checked={true}>界面设计</Checkbox>
              <Checkbox checked={false}>功能测试</Checkbox>
              <Chart
                type="bar"
                data={[
                  { name: "周一", value: 12 },
                  { name: "周二", value: 18 }
                ]}
              />
              <Input placeholder="输入任务名称" />
              <Button action="add_task">添加任务</Button>
            </Card>
        """.trimIndent()

        val result = TsxUiCompiler.compile(source)
        assertTrue(result is UiCompileResult.Success)
        val js = (result as UiCompileResult.Success).js
        assertTrue(js.contains("import * as __rt from \"nsh:rt\";"))
        assertTrue(js.contains("mount(function __JasmineRoot() {"))
        assertTrue(js.contains("return __wrapRoot(__root);"))
        assertTrue(js.contains("__ui(\"Card\", { \"title\": \"今日任务\" }"))
        assertTrue(js.contains("__ui(\"Progress\", { \"value\": () => (80) })"))
        assertTrue(js.contains("__ui(\"Checkbox\", { \"checked\": () => (true) }, \"需求分析\")"))
        assertTrue(js.contains("\"action\": \"add_task\""))
        assertTrue(js.contains("\"placeholder\": \"输入任务名称\""))
        assertTrue(js.contains("\"type\": \"bar\""))
        assertTrue(js.contains("name: \"周一\""))
        assertTrue(js.contains("function __Checkbox("))
        assertTrue(js.contains("function __Chart("))
    }

    @Test
    fun supportsStateDeclarationsAndEvents() {
        val source = """
            const done = signal(true);
            const label = computed(() => done() ? "已完成" : "未完成");
            <Card title="交互示例">
              <Checkbox checked={done()} onChange={(e) => done.set(e.checked)}>任务</Checkbox>
              <Text>{label()}</Text>
              <Button onPress={() => done.set(!done())}>切换</Button>
            </Card>
        """.trimIndent()

        val result = TsxUiCompiler.compile(source)
        assertTrue(result is UiCompileResult.Success)
        val js = (result as UiCompileResult.Success).js
        assertTrue(js.contains("const done = signal(true);"))
        assertTrue(js.contains("const label = computed(() => done() ? \"已完成\" : \"未完成\");"))
        assertTrue(js.contains("\"checked\": () => (done())"))
        // 事件处理器必须保持为函数，不能再包一层 accessor
        assertTrue(js.contains("\"onChange\": ((e) => done.set(e.checked))"))
        assertTrue(js.contains("\"onPress\": (() => done.set(!done()))"))
        assertTrue(js.contains("return (__ui(\"Card\""))
    }

    @Test
    fun supportsReturnStatementAndFunctionComponents() {
        val source = """
            function BadgeRow() {
              return <Row><Text>子组件</Text></Row>;
            }
            return <Stack><BadgeRow /></Stack>;
        """.trimIndent()

        val result = TsxUiCompiler.compile(source)
        assertTrue(result is UiCompileResult.Success)
        val js = (result as UiCompileResult.Success).js
        assertTrue(js.contains("function BadgeRow() {"))
        assertTrue(js.contains("return __ui(\"Row\""))
        assertTrue(js.contains("return __ui(\"Stack\""))
        assertTrue(js.contains("__ui((typeof BadgeRow !== \"undefined\" ? BadgeRow : \"BadgeRow\"), {  })"))
    }

    @Test
    fun autoClosesIncompleteStreamingTagsButRejectsBrokenAttribute() {
        val streaming = "<Card title=\"流式\"><Progress value={40} />"
        val ok = TsxUiCompiler.compile(streaming)
        assertTrue(ok is UiCompileResult.Success)
        assertTrue((ok as UiCompileResult.Success).js.contains("__ui(\"Card\""))

        val broken = "<Card title=\"未闭合"
        val failed = TsxUiCompiler.compile(broken)
        assertTrue(failed is UiCompileResult.Failure)
        assertTrue((failed as UiCompileResult.Failure).message.contains("字符串属性未闭合"))
    }

    @Test
    fun rejectsImportExportAndMissingExpression() {
        val importResult = TsxUiCompiler.compile("import { View } from \"nsh\";\n<View />")
        assertTrue(importResult is UiCompileResult.Failure)
        assertTrue((importResult as UiCompileResult.Failure).message.contains("不支持 import/export"))

        val missing = TsxUiCompiler.compile("const x = signal(0);")
        assertTrue(missing is UiCompileResult.Failure)
        assertTrue((missing as UiCompileResult.Failure).message.contains("JSX 表达式"))
    }

    @Test
    fun processorKeepsPreviousCompiledJsDuringStreamingFailure() {
        val first = AssistantContentProcessor.process(
            messageId = 9L,
            raw = "```nsh\n<Card title=\"流式\"><Progress value={40} />\n```",
            previous = emptyList(),
            complete = false,
        )
        val firstNsh = first.single() as ChatSegment.Nsh
        assertNotNull(firstNsh.js)

        val streamingBroken = AssistantContentProcessor.process(
            messageId = 9L,
            raw = "```nsh\n<Card title=\"流式\"><Progress value={40} /><Text>{count</Card>",
            previous = first,
            complete = false,
        )
        val brokenNsh = streamingBroken.single() as ChatSegment.Nsh
        assertEquals(firstNsh.js, brokenNsh.js)
        assertNull(brokenNsh.error)

        val finalBroken = AssistantContentProcessor.process(
            messageId = 9L,
            raw = "```nsh\n<Card>\n```",
            previous = streamingBroken,
            complete = true,
        )
        val finalNsh = finalBroken.single() as ChatSegment.Nsh
        assertNull(finalNsh.js)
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
