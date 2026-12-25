package com.jasmine.feature.agent

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import com.jasmine.core.ui.asString
import com.jasmine.feature.agent.toAgentUiText
import com.longbridge.nsh.NshView
import kotlinx.serialization.json.JsonPrimitive

private const val TAG = "NshHost"

/**
 * Agent Feature 的聊天内容（供 :app 通过 agentSlot 嵌入）：
 * 中间的整个聊天区域由 NSH（NshView）渲染，底部输入框、主题与发送动作留在 Jetpack Compose。
 *
 * 对话由本模块的 AgentViewModel（装配好的 Rust 运行时）驱动；顶部悬浮按钮、底部悬浮导航、
 * 设置页与启动动画由宿主壳层负责，这里不接管。
 */
@Composable
internal fun AgentScreenContent(
    state: AgentUiState,
    onSendMessage: (String) -> Unit,
    onUiAction: (String, String, String?) -> Unit,
    modifier: Modifier = Modifier,
    onCancelReply: () -> Unit = {},
) {
    val dark = state.appTheme.isDark(isSystemInDarkTheme())
    val context = LocalContext.current
    val scheme = MaterialTheme.colorScheme
    val palette = remember(scheme) {
        mapOf(
            "background" to scheme.background.toNshHex(),
            "surface" to scheme.surface.toNshHex(),
            "surfaceVariant" to scheme.surfaceVariant.toNshHex(),
            "text" to scheme.onSurface.toNshHex(),
            "muted" to scheme.onSurfaceVariant.toNshHex(),
            "border" to scheme.outlineVariant.toNshHex(),
            "primary" to scheme.primary.toNshHex(),
            "onPrimary" to scheme.onPrimary.toNshHex(),
            "primaryContainer" to scheme.primaryContainer.toNshHex(),
            "error" to scheme.error.toNshHex(),
        )
    }
    val payload = state.toNshChatPayload(dark, palette) { error ->
        error.toAgentUiText().asString(context)
    }
    val currentOnUiAction by rememberUpdatedState(onUiAction)
    val focusManager = LocalFocusManager.current
    val keyboardController = LocalSoftwareKeyboardController.current
    val currentFocusManager by rememberUpdatedState(focusManager)
    val currentKeyboardController by rememberUpdatedState(keyboardController)
    var input by remember { mutableStateOf("") }
    var inputFocused by remember { mutableStateOf(false) }
    val density = LocalDensity.current
    val imeVisible = WindowInsets.ime.getBottom(density) > 0
    // 键盘由动态界面内的输入框唤起时隐藏底部输入栏，避免它被键盘顶起；
    // 底部输入框自身获得焦点时保持显示，便于继续输入和发送。
    val showComposer = !imeVisible || inputFocused

    fun submit() {
        val text = input.trim()
        if (text.isEmpty() || state.busy) return
        input = ""
        currentFocusManager.clearFocus()
        currentKeyboardController?.hide()
        onSendMessage(text)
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
            AndroidView(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f),
                factory = { ctx ->
                    NshView(ctx).apply {
                        setErrorListener { message -> Log.e(TAG, message) }
                        setLimits(128, 0, 10_000, 2_000, 50_000)
                        // 整个聊天区域与 DIL 动态界面共用这一个 NSH VM；只授予 ui.action 回传动作
                        setGrantedCapabilities(
                            """{"network":{"hosts":[],"http":[]},"process":{"execute":[],"exit":false,"env":[]},"fs":{"read":[],"write":[]},"statusBar":false,"clipboard":false,"picker":false,"host":["ui.action"],"openUrl":false}""",
                        )
                        // 触摸聊天/动态界面区域时释放底部 Compose 输入框焦点，避免两个输入框同时处于激活态
                        setOnTouchListener { _, event ->
                            if (event.actionMasked == android.view.MotionEvent.ACTION_DOWN) {
                                currentFocusManager.clearFocus()
                            }
                            false
                        }
                        val actionHandler = Handler(Looper.getMainLooper())
                        handle("ui.action") { data, reply ->
                            val map = data as? Map<*, *>
                            val blockId = map?.get("blockId")?.toString().orEmpty()
                            val action = map?.get("action")?.toString().orEmpty()
                            val payloadJson = map?.get("payload")?.let { encodeUiActionJson(it) }
                            Log.d(TAG, "ui.action block=$blockId action=$action payload=$payloadJson")
                            if (action == "copy_text") {
                                val text = (map?.get("payload") as? Map<*, *>)?.get("text")?.toString().orEmpty()
                                actionHandler.post {
                                    val clipboard = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                    clipboard?.setPrimaryClip(ClipData.newPlainText("茉莉", text))
                                    Toast.makeText(ctx, "已复制到剪贴板", Toast.LENGTH_SHORT).show()
                                }
                                reply.resolve(mapOf("ok" to true, "message" to "文本已复制"))
                                return@handle
                            }
                            actionHandler.post {
                                Toast.makeText(ctx, "动态界面动作：$action", Toast.LENGTH_SHORT).show()
                                currentOnUiAction(blockId, action, payloadJson)
                            }
                            reply.resolve(mapOf("ok" to true, "message" to "宿主已收到动作「$action」"))
                        }
                        setParams(payload)
                        val loaded = loadAssetBundle("nsh")
                        Log.i(TAG, "NshChat load: loaded=$loaded")
                    }
                },
                update = { view ->
                    view.send("chat", payload)
                },
                onRelease = { view -> view.destroy() },
            )

            if (showComposer) {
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
                                .onFocusChanged { inputFocused = it.isFocused }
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
                    if (state.busy) {
                        OutlinedButton(
                            onClick = onCancelReply,
                            shape = RoundedCornerShape(14.dp),
                            contentPadding = PaddingValues(horizontal = 18.dp, vertical = 12.dp),
                        ) {
                            Text(text = "停止", fontWeight = FontWeight.Medium)
                        }
                    } else {
                        Button(
                            onClick = { submit() },
                            enabled = input.isNotBlank(),
                            shape = RoundedCornerShape(14.dp),
                            contentPadding = PaddingValues(horizontal = 18.dp, vertical = 12.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = MaterialTheme.colorScheme.primary,
                                contentColor = MaterialTheme.colorScheme.onPrimary,
                            ),
                        ) {
                            Text(text = "发送", fontWeight = FontWeight.Medium)
                        }
                    }
                }
            }
        }
    }
}

private fun encodeUiActionJson(value: Any?): String = when (value) {
    null -> "null"
    is String -> JsonPrimitive(value).toString()
    is Number, is Boolean -> value.toString()
    is Map<*, *> -> value.entries.joinToString(separator = ",", prefix = "{", postfix = "}") { (key, item) ->
        "\"${escapeUiActionJson(key.toString())}\":${encodeUiActionJson(item)}"
    }

    is Iterable<*> -> value.joinToString(separator = ",", prefix = "[", postfix = "]") { encodeUiActionJson(it) }
    is Array<*> -> value.joinToString(separator = ",", prefix = "[", postfix = "]") { encodeUiActionJson(it) }
    else -> JsonPrimitive(value.toString()).toString()
}

private fun escapeUiActionJson(value: String): String = buildString {
    value.forEach { ch ->
        when (ch) {
            '\\' -> append("\\\\")
            '"' -> append("\\\"")
            '\n' -> append("\\n")
            '\r' -> append("\\r")
            '\t' -> append("\\t")
            else -> if (ch.code < 0x20) append("\\u").append(ch.code.toString(16).padStart(4, '0')) else append(ch)
        }
    }
}
