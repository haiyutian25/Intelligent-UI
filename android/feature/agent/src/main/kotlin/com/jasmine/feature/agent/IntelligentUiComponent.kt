package com.jasmine.feature.agent

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import com.longbridge.nsh.NshComponent
import com.longbridge.nsh.NshComponentContext
import com.longbridge.nsh.NshView
import kotlinx.serialization.json.JsonPrimitive
import java.io.File

private const val TAG = "IntelligentUiHost"

/**
 * 外层 NSH 聊天区域中的原生组件 `intelligent-ui`：
 * 为每个 ```nsh 动态界面创建独立的 NshView（独立的 QuickJS-ng VM），
 * 将本地编译器生成的 bundle.js 写入缓存目录并通过 loadBundleFile 执行。
 *
 * 安全性：
 * - 仅授予 `ui.action` / `ui.size` 两个 host 能力，关闭网络与文件能力；
 * - 限制内存、节点与调用次数；
 * - 每个界面独立 VM，不能访问宿主或其它界面的状态。
 */
internal class IntelligentUiComponent(
    private val componentContext: NshComponentContext,
    private val onUiAction: (blockId: String, action: String, payloadJson: String?) -> Unit,
) : NshComponent {
    private val appContext: Context = componentContext.context.applicationContext
    private val mainHandler = Handler(Looper.getMainLooper())
    private val container = object : FrameLayout(componentContext.context) {
        override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
            val width = MeasureSpec.getSize(widthMeasureSpec)
            if (width > 0) {
                val widthDp = width / resources.displayMetrics.density
                if (widthDp > 0f && (!sizeInitialized || kotlin.math.abs(widthDp - lastReportedWidthDp) > 0.5f)) {
                    sizeInitialized = true
                    lastReportedWidthDp = widthDp
                    if (lastReportedHeightDp <= 0f) {
                        lastReportedHeightDp = INITIAL_HEIGHT_DP
                    }
                    val heightDp = lastReportedHeightDp
                    mainHandler.post { componentContext.setSize(widthDp, heightDp) }
                }
            }
            super.onMeasure(widthMeasureSpec, heightMeasureSpec)
        }
    }

    private var nshView: NshView? = null
    private var bundleFile: File? = null
    private var blockId: String = ""
    private var currentJs: String? = null
    private var pendingJs: String? = null
    private var pendingComplete: Boolean = true
    private var paletteJson: String = ""
    private var dark: Boolean = false
    private var loadScheduled = false
    private var sizeInitialized = false
    private var lastReportedWidthDp: Float = 0f
    private var lastReportedHeightDp: Float = 0f

    private val loadRunnable = Runnable { performLoad() }

    override fun view(): View = container

    override fun setProp(name: String, value: Any?) {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            mainHandler.post { setProp(name, value) }
            return
        }
        when (name) {
            "blockId" -> {
                val next = value?.toString() ?: ""
                if (next != blockId) {
                    blockId = next
                    resetView()
                }
            }

            "js" -> {
                val next = (value as? String).orEmpty()
                if (next != pendingJs) {
                    pendingJs = next
                    scheduleLoad(immediate = pendingComplete)
                }
            }

            "complete" -> {
                pendingComplete = value == true
                if (pendingComplete && pendingJs != currentJs) {
                    scheduleLoad(immediate = true)
                }
            }

            "paletteJson" -> {
                paletteJson = (value as? String).orEmpty()
                pushTheme()
            }

            "dark" -> {
                dark = value == true
                pushTheme()
            }
        }
    }

    override fun destroy() {
        mainHandler.removeCallbacks(loadRunnable)
        loadScheduled = false
        resetView()
        container.removeAllViews()
    }

    private fun resetView() {
        mainHandler.removeCallbacks(loadRunnable)
        loadScheduled = false
        nshView?.destroy()
        nshView = null
        container.removeAllViews()
        currentJs = null
        bundleFile = null
        lastReportedHeightDp = 0f
    }

    private fun scheduleLoad(immediate: Boolean) {
        mainHandler.removeCallbacks(loadRunnable)
        loadScheduled = false
        if (pendingJs.isNullOrBlank()) return
        when {
            immediate -> {
                loadScheduled = true
                mainHandler.post(loadRunnable)
            }

            else -> {
                loadScheduled = true
                mainHandler.postDelayed(loadRunnable, STREAM_DEBOUNCE_MS)
            }
        }
    }

    private fun performLoad() {
        loadScheduled = false
        val js = pendingJs ?: return
        if (js.isBlank()) return
        if (js == currentJs && nshView != null) {
            pushTheme()
            return
        }
        val file = writeBundle(js)
        bundleFile = file
        val view = ensureNshView()
        val paramsOk = view.setParams(
            mapOf(
                "blockId" to blockId,
                "dark" to dark,
                "paletteJson" to paletteJson,
            ),
        )
        val loaded = view.loadBundleFile(file)
        Log.i(TAG, "block=$blockId load params=$paramsOk loaded=$loaded js=${js.length}B")
        if (loaded) {
            currentJs = js
        } else {
            Log.e(TAG, "block=$blockId loadBundleFile failed")
        }
    }

    private fun ensureNshView(): NshView {
        nshView?.let { return it }
        val view = NshView(componentContext.context).apply {
            setErrorListener { message -> Log.e(TAG, "block=$blockId nsh error: $message") }
            setLimits(128, 0, 20_000, 3_000, 80_000)
            setGrantedCapabilities("""{"host":["ui.action","ui.size"]}""")
            handle("ui.action") { data, reply ->
                val map = data as? Map<*, *>
                val action = map?.get("action")?.toString().orEmpty()
                val payloadJson = map?.get("payload")?.let { encodeJson(it) }
                val currentBlock = blockId
                Log.d(TAG, "block=$blockId ui.action action=$action payload=$payloadJson")
                mainHandler.post { onUiAction(currentBlock, action, payloadJson) }
                reply.resolve(mapOf("ok" to true, "message" to "宿主已收到动作「$action」"))
            }
            handle("ui.size") { data, reply ->
                val map = data as? Map<*, *>
                val width = (map?.get("width") as? Number)?.toFloat()
                val height = (map?.get("height") as? Number)?.toFloat()
                Log.d(TAG, "block=$blockId ui.size raw width=$width height=$height")
                if (width != null && height != null && width > 0f && height > 0f) {
                    updateSize(width, height)
                }
                reply.resolve(mapOf("ok" to true))
            }
        }
        container.addView(
            view,
            FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT),
        )
        nshView = view
        return view
    }

    private fun updateSize(widthDp: Float, heightDp: Float) {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            mainHandler.post { updateSize(widthDp, heightDp) }
            return
        }
        val widthChanged = kotlin.math.abs(widthDp - lastReportedWidthDp) > 0.5f
        val heightChanged = kotlin.math.abs(heightDp - lastReportedHeightDp) > 0.5f
        if (!widthChanged && !heightChanged) return
        lastReportedWidthDp = widthDp
        lastReportedHeightDp = heightDp
        componentContext.setSize(widthDp.coerceAtLeast(1f), heightDp.coerceAtLeast(1f))
        Log.d(TAG, "block=$blockId size=${widthDp}x${heightDp}")
    }

    private fun pushTheme() {
        nshView?.send(
            "theme",
            mapOf(
                "dark" to dark,
                "paletteJson" to paletteJson,
            ),
        )
    }

    private fun writeBundle(js: String): File {
        val safeId = blockId.ifBlank { "block" }.replace(Regex("[^A-Za-z0-9_.-]"), "_")
        val directory = File(appContext.cacheDir, "intelligent-ui/$safeId").apply { mkdirs() }
        val target = File(directory, "bundle.js")
        val temp = File(directory, "bundle.js.tmp")
        temp.writeText(js, Charsets.UTF_8)
        if (target.exists()) target.delete()
        if (!temp.renameTo(target)) {
            target.writeText(js, Charsets.UTF_8)
            temp.delete()
        }
        File(directory, "capabilities.json").writeText(CAPABILITIES_JSON, Charsets.UTF_8)
        File(directory, "app.json").writeText("""{"id":"com.jasmine.intelligentui"}""", Charsets.UTF_8)
        return target
    }

    private fun encodeJson(value: Any?): String = when (value) {
        null -> "null"
        is String -> JsonPrimitive(value).toString()
        is Number, is Boolean -> value.toString()
        is Map<*, *> -> value.entries.joinToString(separator = ",", prefix = "{", postfix = "}") { (key, item) ->
            "\"${escapeJson(key.toString())}\":${encodeJson(item)}"
        }

        is Iterable<*> -> value.joinToString(separator = ",", prefix = "[", postfix = "]") { encodeJson(it) }
        is Array<*> -> value.joinToString(separator = ",", prefix = "[", postfix = "]") { encodeJson(it) }
        else -> JsonPrimitive(value.toString()).toString()
    }

    private fun escapeJson(value: String): String = buildString {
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

    private companion object {
        const val STREAM_DEBOUNCE_MS = 80L
        const val INITIAL_HEIGHT_DP = 220f
        const val CAPABILITIES_JSON =
            """{"network":{"hosts":[],"http":[]},"process":{"execute":[],"exit":false,"env":[]},"fs":{"read":[],"write":[]},"statusBar":false,"clipboard":false,"picker":false,"host":["ui.action","ui.size"],"openUrl":false}"""
    }
}
