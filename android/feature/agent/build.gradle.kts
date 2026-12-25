import java.io.File
import java.util.Properties

plugins {
    id("jasmine.android.library")
    id("jasmine.compose")
    id("jasmine.hilt")
    alias(libs.plugins.kotlin.serialization)
}

// Rust 工具链与产物路径：cargo-ndk 构建 arm64-v8a cdylib，
// uniffi-bindgen 从同一 cdylib 生成 Kotlin 绑定，构建脚本生成权限清单片段。
val isWindows = System.getProperty("os.name").startsWith("Windows", ignoreCase = true)
val exeSuffix = if (isWindows) ".exe" else ""
val cargoHomeDir = File(
    System.getenv("CARGO_HOME") ?: File(System.getProperty("user.home"), ".cargo").absolutePath,
)
val cargoBinDir = File(cargoHomeDir, "bin")
val cargoExecutable = File(cargoBinDir, "cargo$exeSuffix")
val cargoCommand = if (cargoExecutable.isFile) cargoExecutable.absolutePath else "cargo"
val rustProjectDir = rootProject.file("../rust")
val rustTargetDir = File(rustProjectDir, "target")
val androidTargetDir = File(rustTargetDir, "aarch64-linux-android/release")
val agentLibFile = File(androidTargetDir, "libagent_ffi.so")

val generatedDir = File(layout.buildDirectory.get().asFile, "generated/agent")
val generatedKotlinDir = File(generatedDir, "uniffi")
val generatedJniLibsDir = File(generatedDir, "jniLibs")
val generatedManifestFile = File(generatedDir, "manifest/AndroidManifest.xml")
val stagedNativeLibDir = File(generatedDir, "native")
val stagedNativeLibFile = File(stagedNativeLibDir, "libagent_ffi.so")

fun androidSdkRoots(): List<File> {
    val localProperties = Properties()
    val localPropertiesFile = rootProject.file("local.properties")
    if (localPropertiesFile.isFile) {
        localPropertiesFile.inputStream().use { localProperties.load(it) }
    }
    return listOfNotNull(
        System.getenv("ANDROID_HOME"),
        System.getenv("ANDROID_SDK_ROOT"),
        localProperties.getProperty("sdk.dir"),
    ).map(::File).filter { it.isDirectory }
}

val androidNdkDir: File? = run {
    val explicit = System.getenv("ANDROID_NDK_HOME")?.let(::File)?.takeIf { it.isDirectory }
    explicit ?: androidSdkRoots()
        .map { File(it, "ndk") }
        .filter { it.isDirectory }
        .flatMap { ndkRoot -> ndkRoot.listFiles()?.filter { it.isDirectory }?.sortedBy { it.name }.orEmpty() }
        .lastOrNull()
}

val buildAgentRust = tasks.register<Exec>("buildAgentRust") {
    group = "agent"
    description = "使用 cargo-ndk 构建 arm64-v8a libagent_ffi.so，并生成 Android 权限清单片段"
    workingDir = rustProjectDir
    environment(
        "PATH",
        "${cargoBinDir.absolutePath}${File.pathSeparator}${System.getenv("PATH").orEmpty()}",
    )
    environment("CARGO", cargoCommand)
    androidNdkDir?.let { environment("ANDROID_NDK_HOME", it.absolutePath) }
    environment("AGENT_PERMISSION_MANIFEST_OUT", generatedManifestFile.absolutePath)
    commandLine(
        cargoCommand,
        "ndk",
        "-t",
        "arm64-v8a",
        "-P",
        "26",
        "build",
        "--release",
        "-p",
        "agent-ffi",
        "--target-dir",
        rustTargetDir.absolutePath,
    )
}

val stageAgentNativeLib = tasks.register<Copy>("stageAgentNativeLib") {
    group = "agent"
    description = "暂存未剥离符号的 cdylib，供 UniFFI 生成绑定"
    dependsOn(buildAgentRust)
    outputs.upToDateWhen { false }
    from(agentLibFile)
    into(stagedNativeLibDir)
}

val generateAgentBindings = tasks.register<Exec>("generateAgentBindings") {
    group = "agent"
    description = "从编译出的 cdylib 生成 Kotlin 绑定（库同源同版本，不手工生成）"
    dependsOn(stageAgentNativeLib)
    workingDir = rustProjectDir
    environment(
        "PATH",
        "${cargoBinDir.absolutePath}${File.pathSeparator}${System.getenv("PATH").orEmpty()}",
    )
    environment("CARGO", cargoCommand)
    commandLine(
        cargoCommand,
        "run",
        "--quiet",
        "-p",
        "uniffi-bindgen",
        "--",
        "generate",
        "--library",
        stagedNativeLibFile.absolutePath,
        "--language",
        "kotlin",
        "--out-dir",
        generatedKotlinDir.absolutePath,
        "--no-format",
    )
}

val hostTag = when {
    isWindows -> "windows-x86_64"
    System.getProperty("os.name").startsWith("Mac", ignoreCase = true) -> "darwin-x86_64"
    else -> "linux-x86_64"
}

val stripAgentNativeLib = tasks.register<Exec>("stripAgentNativeLib") {
    group = "agent"
    description = "在生成绑定之后剥离符号以控制 .so 体积"
    dependsOn(generateAgentBindings)
    val llvmStrip = androidNdkDir?.let {
        File(it, "toolchains/llvm/prebuilt/$hostTag/bin/llvm-strip$exeSuffix")
    }
    if (llvmStrip != null && llvmStrip.isFile) {
        executable = llvmStrip.absolutePath
        args("--strip-unneeded", stagedNativeLibFile.absolutePath)
    } else {
        // 未找到 NDK llvm-strip 时不剥离符号，保留可用产物。
        commandLine(cargoCommand, "--version")
    }
}

val copyAgentNativeLib = tasks.register<Copy>("copyAgentNativeLib") {
    group = "agent"
    dependsOn(stripAgentNativeLib)
    from(stagedNativeLibFile)
    into(File(generatedJniLibsDir, "arm64-v8a"))
}

android {
    namespace = "com.jasmine.feature.agent"

    sourceSets.getByName("main") {
        kotlin.srcDirs(generatedKotlinDir.absolutePath)
        jniLibs.srcDirs(generatedJniLibsDir.absolutePath)
        manifest.srcFile(generatedManifestFile.absolutePath)
    }
}

tasks.named("preBuild") {
    dependsOn(generateAgentBindings, copyAgentNativeLib)
}
tasks.matching { it.name.contains("Manifest") }.configureEach {
    dependsOn(buildAgentRust)
}
tasks.matching { it.name.startsWith("lint") }.configureEach {
    dependsOn(generateAgentBindings)
}
tasks.matching { it.name.startsWith("compile") && it.name.contains("Kotlin") }.configureEach {
    dependsOn(generateAgentBindings)
}
tasks.matching {
    it.name.contains("JniLibs") || it.name.contains("JniLibFolders") || it.name.contains("NativeLibs")
}.configureEach {
    dependsOn(copyAgentNativeLib)
}

dependencies {
    implementation(project(":domain"))
    implementation(project(":core:common"))
    implementation(project(":core:designsystem"))
    implementation(project(":core:ui"))
    implementation(project(":core:logger"))
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.compose.material.icons.core)
    implementation(libs.androidx.hilt.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.viewmodel.ktx)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.serialization.json)
    implementation(files("../../app/libs/nsh.aar"))
    // UniFFI 生成的 Kotlin 绑定通过 JNA 调用 Rust cdylib。
    implementation("net.java.dev.jna:jna:5.17.0@aar")
    testImplementation(testFixtures(project(":domain")))
    testImplementation(project(":core:testing"))
    testImplementation(libs.turbine)
    testImplementation(libs.mockwebserver)
}
