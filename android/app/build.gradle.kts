plugins {
    id("jasmine.android.application")
    id("jasmine.compose")
    id("jasmine.hilt")
    alias(libs.plugins.kotlin.serialization)
}

// 发布签名只在 CI 提供材料时启用：本地没有 keystore 也能正常出 debug 包
val releaseKeystoreFile: String? = System.getenv("RELEASE_KEYSTORE_FILE")
val releaseKeystorePassword: String? = System.getenv("RELEASE_KEYSTORE_PASSWORD")
val releaseKeyAlias: String? = System.getenv("RELEASE_KEY_ALIAS")
val releaseKeyPassword: String? = System.getenv("RELEASE_KEY_PASSWORD")
val hasReleaseSigning = !releaseKeystoreFile.isNullOrBlank() &&
    !releaseKeystorePassword.isNullOrBlank() &&
    !releaseKeyAlias.isNullOrBlank() &&
    !releaseKeyPassword.isNullOrBlank()

android {
    namespace = "com.lhzkml.jasmineagent"
    defaultConfig {
        applicationId = "com.lhzkml.jasmineagent"
        // 版本号集中在 gradle/libs.versions.toml，发布工作流也从那里读 tag
        versionCode = libs.versions.appVersionCode.get().toInt()
        versionName = libs.versions.appVersionName.get()
        testInstrumentationRunner = "com.lhzkml.jasmineagent.JasmineTestRunner"
        ndk {
            // 真机为 arm64-v8a，只打包该 ABI 的 NSH 运行库，减小 APK 体积与构建时间
            abiFilters += "arm64-v8a"
        }
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = file(releaseKeystoreFile!!)
                storePassword = releaseKeystorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        getByName("release") {
            // 没有正式签名材料时退回测试签名（debug keystore），方便本地直接出可安装的发布包
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
    }

    lint {
        // NSH 运行库仅提供 arm64-v8a，应用有意只打包该 ABI
        disable += "ChromeOsAbiSupport"
    }
}

dependencies {
    implementation(project(":feature:home"))
    implementation(project(":feature:agent"))
    implementation(project(":domain"))
    implementation(project(":data"))
    implementation(project(":core:common"))
    implementation(project(":core:designsystem"))
    implementation(project(":core:ui"))
    implementation(project(":core:logger"))
    implementation(project(":core:network"))
    implementation(project(":core:database"))
    implementation(project(":core:datastore"))
    implementation(project(":core:workmanager"))
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.appcompat)
    implementation(libs.androidx.navigation.compose)
    implementation(libs.androidx.hilt.work)
    implementation(libs.androidx.work.runtime.ktx)
    implementation(libs.androidx.lifecycle.viewmodel.ktx)
    implementation(libs.androidx.lifecycle.viewmodel.savedstate)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.serialization.json)
    implementation(files("libs/nsh.aar"))
    testImplementation(project(":core:testing"))
    testImplementation(testFixtures(project(":domain")))
    testImplementation(libs.turbine)
    androidTestImplementation(libs.androidx.navigation.testing)
    androidTestImplementation(testFixtures(project(":domain")))
    androidTestImplementation(libs.dagger.hilt.android.testing)
    kspAndroidTest(libs.dagger.hilt.compiler)
}
