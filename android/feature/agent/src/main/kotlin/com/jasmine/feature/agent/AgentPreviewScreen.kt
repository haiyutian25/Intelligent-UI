package com.jasmine.feature.agent

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.jasmine.core.designsystem.floating.FloatingActionItem
import com.jasmine.core.designsystem.floating.FloatingTopBar
import com.jasmine.core.designsystem.floating.FloatingTopBarStyle

private val CardBorderWidth = 1.dp

@Composable
internal fun AgentPreviewScreen(
    modifier: Modifier = Modifier,
    onBack: () -> Unit = {},
    viewModel: AgentPreviewViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    BackHandler(onBack = onBack)
    Surface(
        modifier = modifier.fillMaxSize(),
        color = MaterialTheme.colorScheme.background,
    ) {
        Box(Modifier.fillMaxSize()) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .statusBarsPadding()
                    .navigationBarsPadding(),
            ) {
                Text(
                    text = "装配预览",
                    style = MaterialTheme.typography.headlineMedium.copy(fontSize = 30.sp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 20.dp, end = 76.dp, top = 12.dp, bottom = 2.dp),
                )
                LazyColumn(
                    modifier = Modifier.fillMaxWidth().weight(1f),
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 24.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    val preview = state.preview
                    if (preview == null) {
                        item(key = "placeholder") { PreviewPlaceholder(state) }
                    } else {
                        item(key = "overview") { OverviewCard(preview) }
                        item(key = "modules") { ModulesCard(preview.modules) }
                        item(key = "permissions") { PermissionsCard(preview.permissions) }
                        item(key = "tools") { ToolsCard(preview.tools) }
                        item(key = "prompt") { PromptCard(preview) }
                    }
                }
            }
            FloatingTopBar(
                items = listOf(
                    FloatingActionItem(
                        id = "agent-preview-back",
                        contentDescription = "返回",
                        icon = Icons.AutoMirrored.Filled.ArrowBack,
                        onClick = onBack,
                    ),
                ),
                modifier = Modifier.align(Alignment.TopEnd),
                style = previewFloatingStyle(),
            )
        }
    }
}

@Composable
private fun previewFloatingStyle(): FloatingTopBarStyle = FloatingTopBarStyle(
    containerColor = MaterialTheme.colorScheme.surface.copy(alpha = 0.94f),
    contentColor = MaterialTheme.colorScheme.onSurface,
    elevation = 6.dp,
)

/** 卡片容器：沿用设置页的圆角、描边与底色。 */
@Composable
private fun SettingsCard(
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    Surface(
        shape = MaterialTheme.shapes.large,
        color = MaterialTheme.colorScheme.surfaceContainerLow,
        border = BorderStroke(CardBorderWidth, MaterialTheme.colorScheme.outlineVariant),
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            content = content,
        )
    }
}

@Composable
private fun PreviewPlaceholder(state: AgentPreviewUiState) {
    if (state.errorCode != null) {
        Surface(
            shape = MaterialTheme.shapes.large,
            color = MaterialTheme.colorScheme.errorContainer,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = "装配产物初始化失败（${state.errorCode}）",
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.onErrorContainer,
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    text = state.errorMessage.orEmpty().ifBlank { "未提供错误详情" },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onErrorContainer,
                )
            }
        }
    } else {
        SettingsCard {
            Text(
                text = "正在读取装配产物…",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun KeyValueRow(label: String, value: String, monospace: Boolean = false) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        SelectionContainer {
            Text(
                text = value,
                style = MaterialTheme.typography.bodySmall,
                fontFamily = if (monospace) FontFamily.Monospace else null,
            )
        }
    }
}

@Composable
private fun OverviewCard(preview: AgentPreviewData) {
    SettingsCard {
        Text("产物信息", style = MaterialTheme.typography.titleMedium)
        KeyValueRow("装配指纹", preview.fingerprint, monospace = true)
        KeyValueRow("格式版本", preview.formatVersion.toString())
        KeyValueRow("装配器版本", preview.assemblerVersion)
        KeyValueRow("模型协议", preview.modelProtocol ?: "未包含 Model 模块")
        KeyValueRow("循环参数", "最大迭代 ${preview.loopMaxIterations} 次")
        KeyValueRow("终止条件", preview.loopTermination)
        KeyValueRow(
            label = "Token 粗估（估算）",
            value = "约 ${preview.tokenEstimate} tokens（提示词 ${preview.promptCharCount} 字符，按 4 字符 ≈ 1 token 粗估）",
        )
    }
}

@Composable
private fun ModulesCard(modules: List<AgentModuleVersion>) {
    SettingsCard {
        Text("模块与版本（模块序）", style = MaterialTheme.typography.titleMedium)
        modules.forEachIndexed { index, module ->
            Text(
                text = "${index + 1}. ${module.id}  v${module.version}",
                style = MaterialTheme.typography.bodySmall,
            )
        }
    }
}

@Composable
private fun PermissionsCard(permissions: List<String>) {
    SettingsCard {
        Text("权限清单", style = MaterialTheme.typography.titleMedium)
        if (permissions.isEmpty()) {
            Text("（无声明式权限）", style = MaterialTheme.typography.bodySmall)
        } else {
            permissions.forEach { permission ->
                Text(
                    text = "• $permission",
                    style = MaterialTheme.typography.bodySmall,
                    fontFamily = FontFamily.Monospace,
                )
            }
        }
        Text(
            text = "执行强制点：工具执行入口按调用参数推导所需能力并对照本清单校验；受控网络执行器对每次实际请求（含重定向目标）重新推导校验；越权即拒绝执行并返回结构化错误。",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun ToolsCard(tools: List<AgentToolSpec>) {
    SettingsCard {
        Text("工具清单", style = MaterialTheme.typography.titleMedium)
        if (tools.isEmpty()) {
            Text("（无工具）", style = MaterialTheme.typography.bodySmall)
        }
        tools.forEach { tool ->
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(tool.name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Medium)
                Text(tool.description, style = MaterialTheme.typography.bodySmall)
                Surface(
                    shape = MaterialTheme.shapes.medium,
                    color = MaterialTheme.colorScheme.surfaceVariant,
                ) {
                    SelectionContainer {
                        Text(
                            text = tool.parametersJson,
                            style = MaterialTheme.typography.bodySmall,
                            fontFamily = FontFamily.Monospace,
                            fontSize = 11.sp,
                            modifier = Modifier.padding(8.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun PromptCard(preview: AgentPreviewData) {
    SettingsCard {
        Text("提示词全文", style = MaterialTheme.typography.titleMedium)
        Surface(
            shape = MaterialTheme.shapes.medium,
            color = MaterialTheme.colorScheme.surfaceVariant,
        ) {
            SelectionContainer {
                Text(
                    text = preview.prompt,
                    style = MaterialTheme.typography.bodySmall,
                    fontFamily = FontFamily.Monospace,
                    fontSize = 11.sp,
                    modifier = Modifier.padding(10.dp),
                )
            }
        }
    }
}
