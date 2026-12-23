package com.jasmine.feature.agent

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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import com.jasmine.core.ui.asString
import com.jasmine.feature.agent.toAgentUiText
import com.longbridge.nsh.NshView

private const val TAG = "NshHost"

/**
 * Agent Feature 的聊天内容（供 :app 通过 agentSlot 嵌入）：
 * 中间的整个聊天区域由 NSH（NshView）渲染，底部输入框、主题与发送动作留在 Jetpack Compose。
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
    val currentOnNshAction by rememberUpdatedState(onNshAction)
    var input by remember { mutableStateOf("") }

    fun submit() {
        val text = input.trim()
        if (text.isEmpty() || state.busy) return
        input = ""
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
                        // 最小权限：仅允许回传 chat.action，不授予网络/文件能力
                        setGrantedCapabilities("""{"host":["chat.action"]}""")
                        setParams(payload)
                        handle("chat.action") { data, reply ->
                            val title = ((data as? Map<*, *>)?.get("title") as? String) ?: "操作"
                            Toast.makeText(ctx, "宿主收到 NSH 调用：$title", Toast.LENGTH_SHORT).show()
                            currentOnNshAction(title)
                            reply.resolve(
                                mapOf(
                                    "ok" to true,
                                    "message" to "宿主已收到「$title」",
                                ),
                            )
                        }
                        val loaded = loadAssetBundle("nsh")
                        Log.i(TAG, "NshChat load: loaded=$loaded")
                    }
                },
                update = { view ->
                    view.send("chat", payload)
                },
                onRelease = { view -> view.destroy() },
            )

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
                    enabled = input.isNotBlank() && !state.busy,
                    shape = RoundedCornerShape(14.dp),
                    contentPadding = PaddingValues(horizontal = 18.dp, vertical = 12.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.primary,
                        contentColor = MaterialTheme.colorScheme.onPrimary,
                    ),
                ) {
                    Text(text = if (state.busy) "回复中" else "发送", fontWeight = FontWeight.Medium)
                }
            }
        }
    }
}
