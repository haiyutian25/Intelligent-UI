package com.jasmine.feature.agent

import android.util.Log
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import com.jasmine.feature.agent.chat.ChatSpec
import com.jasmine.feature.agent.chat.ChatMetric
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import com.jasmine.core.ui.asString
import com.jasmine.feature.agent.chat.ChatMessage
import com.jasmine.feature.agent.chat.ChatRole
import com.jasmine.feature.agent.toAgentUiText
import com.longbridge.nsh.NshView
import kotlinx.coroutines.delay

private const val TAG = "NshHost"

/**
 * Agent Feature 的聊天内容（供 :app 通过 agentSlot 嵌入）：
 * Compose 负责聊天列表、输入框、主题与状态，动态卡片交给 NSH（NshView）渲染。
 *
 * 对话由本模块的 AgentViewModel + AgentLoop 驱动；顶部悬浮按钮、底部悬浮导航、
 * 设置页与启动动画由宿主壳层负责，这里不接管。
 */
@Composable
internal fun AgentScreenContent(
    state: AgentUiState,
    onSendMessage: (String) -> Unit,
    onNshAction: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val dark = state.appTheme.isDark(isSystemInDarkTheme())
    val messages = state.messages
    val busy = state.busy
    val showTyping = busy && messages.lastOrNull()?.let { message ->
        message.role != ChatRole.ASSISTANT || message.text.isEmpty()
    } != false
    val lastMessageLength = messages.lastOrNull()?.text?.length ?: 0
    val context = LocalContext.current
    var input by remember { mutableStateOf("") }
    val listState = rememberLazyListState()

    fun submit() {
        val text = input.trim()
        if (text.isEmpty() || busy) return
        input = ""
        onSendMessage(text)
    }

    LaunchedEffect(messages.size, busy, lastMessageLength) {
        delay(30)
        val target = messages.lastIndex + if (showTyping) 1 else 0
        if (target >= 0) listState.animateScrollToItem(target)
    }

    Surface(
        modifier = modifier.fillMaxSize(),
        color = MaterialTheme.colorScheme.background,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .windowInsetsPadding(WindowInsets.safeDrawing),
        ) {
            LazyColumn(
                state = listState,
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f),
                // 顶部留出悬浮设置按钮的位置，不额外画标题栏
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 72.dp, bottom = 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                items(items = messages, key = { it.id }) { message ->
                    MessageBubble(
                        message = message,
                        dark = dark,
                        errorText = message.error?.toAgentUiText()?.asString(context),
                        onNshAction = { title ->
                            Toast.makeText(context, "宿主收到 NSH 调用：$title", Toast.LENGTH_SHORT).show()
                            onNshAction(title)
                        },
                    )
                }
                if (showTyping) {
                    item(key = "typing") { TypingBubble() }
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Surface(
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                ) {
                    BasicTextField(
                        value = input,
                        onValueChange = { input = it },
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        textStyle = TextStyle(
                            color = MaterialTheme.colorScheme.onSurface,
                            fontSize = 15.sp,
                        ),
                        cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                        singleLine = true,
                        decorationBox = { innerTextField ->
                            Box {
                                if (input.isEmpty()) {
                                    Text(
                                        text = "输入消息，例如：今天天气怎么样",
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        fontSize = 15.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                innerTextField()
                            }
                        },
                    )
                }
                Button(
                    onClick = { submit() },
                    enabled = input.isNotBlank() && !busy,
                    shape = RoundedCornerShape(14.dp),
                    contentPadding = PaddingValues(horizontal = 18.dp, vertical = 12.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.primary,
                        contentColor = MaterialTheme.colorScheme.onPrimary,
                    ),
                ) {
                    Text(text = if (busy) "回复中" else "发送", fontWeight = FontWeight.Medium)
                }
            }
        }
    }
}

@Composable
private fun TypingBubble() {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 2.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            text = "模型正在回复…",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun MessageBubble(
    message: ChatMessage,
    dark: Boolean,
    errorText: String?,
    onNshAction: (String) -> Unit,
) {
    if (message.role == ChatRole.USER) {
        Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) {
            Surface(
                modifier = Modifier.widthIn(max = 300.dp),
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.primary,
            ) {
                Text(
                    text = message.text,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                    color = MaterialTheme.colorScheme.onPrimary,
                    fontSize = 15.sp,
                )
            }
        }
        return
    }

    // 模型回复是纯文本，不加气泡/卡片包裹；只有 NSH 动态界面本身以卡片呈现
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 2.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        val body = if (message.isError) errorText.orEmpty() else message.text
        if (body.isNotEmpty()) {
            Text(
                text = body,
                style = MaterialTheme.typography.bodyMedium,
                color = if (message.isError) {
                    MaterialTheme.colorScheme.error
                } else {
                    MaterialTheme.colorScheme.onSurface
                },
            )
        }
        message.spec?.let { spec ->
            NshDynamicCard(spec = spec, dark = dark, onNshAction = onNshAction)
        }
    }
}

/** 把 NshView 嵌进 Compose 的聊天消息里；每个动态消息一个独立引擎，离屏/销毁时 destroy。 */
@Composable
private fun NshDynamicCard(
    spec: ChatSpec,
    dark: Boolean,
    onNshAction: (String) -> Unit,
) {
    val currentOnNshAction by rememberUpdatedState(onNshAction)
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(232.dp)
            .clip(RoundedCornerShape(12.dp)),
    ) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { ctx ->
                NshView(ctx).apply {
                    setErrorListener { message -> Log.e(TAG, message) }
                    setLimits(128, 0, 10_000, 2_000, 50_000)
                    // 最小权限：仅允许回传 chat.action，不授予网络/文件能力
                    setGrantedCapabilities("""{"host":["chat.action"]}""")
                    val paramsOk = setParams(
                        mapOf(
                            "spec" to mapOf(
                                "title" to spec.title,
                                "subtitle" to spec.subtitle,
                                "badge" to spec.badge,
                                "metrics" to spec.metrics.map { metric ->
                                    mapOf(
                                        "label" to metric.label,
                                        "value" to metric.value,
                                        "hint" to metric.hint,
                                    )
                                },
                                "chips" to spec.chips,
                                "actionLabel" to spec.actionLabel,
                            ),
                            "dark" to dark,
                        ),
                    )
                    handle("chat.action") { data, reply ->
                        val title = ((data as? Map<*, *>)?.get("title") as? String) ?: "操作"
                        currentOnNshAction(title)
                        reply.resolve(
                            mapOf(
                                "ok" to true,
                                "message" to "宿主已收到「$title」",
                            ),
                        )
                    }
                    val loaded = loadAssetBundle("nsh")
                    Log.i(TAG, "NshView load: params=$paramsOk loaded=$loaded")
                }
            },
            update = { view ->
                view.send("theme", mapOf("dark" to dark))
            },
            onRelease = { view -> view.destroy() },
        )
    }
}
