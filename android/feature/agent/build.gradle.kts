plugins {
    id("jasmine.android.library")
    id("jasmine.compose")
    id("jasmine.hilt")
    alias(libs.plugins.kotlin.serialization)
}

dependencies {
    implementation(project(":domain"))
    implementation(project(":core:common"))
    implementation(project(":core:designsystem"))
    implementation(project(":core:ui"))
    implementation(project(":core:logger"))
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.hilt.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.viewmodel.ktx)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.okhttp)
    implementation(files("../../app/libs/nsh.aar"))
    testImplementation(testFixtures(project(":domain")))
    testImplementation(project(":core:testing"))
    testImplementation(libs.turbine)
    testImplementation(libs.mockwebserver)
}
