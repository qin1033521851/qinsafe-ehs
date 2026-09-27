plugins {
    id("com.android.application")
}

android {
    namespace = "com.ehscompass.assistant"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.ehscompass.assistant"
        minSdk = 26
        targetSdk = 35
        versionCode = 3
        versionName = "0.3.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

val syncWebAssets by tasks.registering(Exec::class) {
    workingDir = rootProject.projectDir.parentFile
    commandLine("node", "scripts/sync-android-assets.mjs")
}

tasks.named("preBuild") {
    dependsOn(syncWebAssets)
}
