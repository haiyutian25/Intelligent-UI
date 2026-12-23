package com.jasmine.feature.agent.chat

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MixedContentParserTest {
    @Test
    fun parsesMixedMarkdownJsonAndNshInOneReply() {
        val raw = """
            # 今日工作总结
            今天完成了主要工作内容。

            ```json
            {"total": 25, "completed": 20}
            ```

            ## 任务情况
            ```nsh
            <Card title="今日任务">
              <Progress value={80} />
              <Checkbox checked={true}>需求分析</Checkbox>
            </Card>
            ```

            **整体表现不错。**
        """.trimIndent()

        val segments = MixedContentParser.parse(raw)
        assertEquals(
            listOf(MixedSegmentKind.MARKDOWN, MixedSegmentKind.JSON, MixedSegmentKind.MARKDOWN, MixedSegmentKind.NSH, MixedSegmentKind.MARKDOWN),
            segments.map { it.kind },
        )
        assertTrue(segments[0].content.contains("# 今日工作总结"))
        assertEquals("json", segments[1].language)
        assertTrue(segments[1].complete)
        assertTrue(segments[1].content.contains("\"total\": 25"))
        assertTrue(segments[2].content.contains("## 任务情况"))
        assertEquals("nsh", segments[3].language)
        assertTrue(segments[3].complete)
        assertTrue(segments[3].content.contains("<Progress value={80} />"))
        assertTrue(segments[4].content.contains("整体表现不错"))
    }

    @Test
    fun keepsUnclosedFenceAsIncompleteSegmentWhileStreaming() {
        val raw = "# 标题\n```nsh\n<Card title=\"流式\">\n  <Progress value={40} />"
        val segments = MixedContentParser.parse(raw)
        assertEquals(listOf(MixedSegmentKind.MARKDOWN, MixedSegmentKind.NSH), segments.map { it.kind })
        val nsh = segments[1]
        assertFalse(nsh.complete)
        assertTrue(nsh.content.contains("<Progress value={40} />"))
    }

    @Test
    fun treatsUnknownFenceAsCodeAndTsxAsNsh() {
        val raw = "```python\nprint(1)\n```\n```tsx\n<Card />\n```"
        val segments = MixedContentParser.parse(raw)
        assertEquals(listOf(MixedSegmentKind.CODE, MixedSegmentKind.NSH), segments.map { it.kind })
        assertEquals("python", segments[0].language)
        assertEquals("print(1)", segments[0].content)
        assertEquals(MixedSegmentKind.NSH, segments[1].kind)
    }

    @Test
    fun handlesTildeFenceAndBlankInput() {
        assertTrue(MixedContentParser.parse("").isEmpty())
        val segments = MixedContentParser.parse("~~~json\n[1,2]\n~~~")
        assertEquals(1, segments.size)
        assertEquals(MixedSegmentKind.JSON, segments[0].kind)
        assertEquals("[1,2]", segments[0].content)
    }
}
