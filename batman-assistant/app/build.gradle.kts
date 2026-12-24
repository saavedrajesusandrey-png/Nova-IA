import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

/** Lee valores de `local.properties` (API keys) sin exponerlos en el código. */
fun localProp(key: String, default: String = ""): String {
    val file = rootProject.file("local.properties")
    if (!file.exists()) return default
    return Properties().apply { file.inputStream().use { load(it) } }.getProperty(key, default)
}

android {
    namespace = "com.jesus.batmanassistant"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.jesus.batmanassistant"
        minSdk = 26
        targetSdk = 35
        versionCode = 10
        versionName = "1.9.0"

        // Solo ARM (cubre cualquier teléfono actual) y achica el APK
        ndk {
            abiFilters += listOf("arm64-v8a", "armeabi-v7a")
        }

        // API key de búsqueda/IA inyectada en BuildConfig desde local.properties
        buildConfigField("String", "BRAIN_API_KEY", "\"${localProp("BRAIN_API_KEY")}\"")
        buildConfigField("String", "BRAIN_MODEL", "\"${localProp("BRAIN_MODEL", "gemini-3.8-flash")}\"")
    }

    // Firma propia (signing.jks): todas las builds usan la misma clave para
    // que las actualizaciones se instalen encima de la anterior sin problemas.
    signingConfigs {
        maybeCreate("debug").apply {
            val store = rootProject.file("signing.jks")
            if (store.exists()) {
                storeFile = store
                storePassword = "android"
                keyAlias = "androiddebugkey"
                keyPassword = "android"
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    packaging {
        resources.excludes += "/META-INF/{AL2.0,LGPL2.1}"
    }
}

dependencies {
    // AndroidX básico
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.fragment:fragment-ktx:1.8.5")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")

    // Jetpack Compose (tema oscuro de la pantalla de configuración)
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-core")
    debugImplementation("androidx.compose.ui:ui-tooling")

    // Bloqueo biométrico (huella / PIN / patrón del sistema)
    implementation("androidx.biometric:biometric:1.2.0-alpha05")

    // Almacenamiento cifrado para la API key
    implementation("androidx.security:security-crypto:1.1.0-alpha06")

    // Cliente HTTP para Gemini / búsqueda en vivo
    implementation("com.squareup.okhttp3:okhttp:4.12.0")

    // Coroutines (flujos del servicio en primer plano)
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")

    // Escucha offline de la palabra clave (Vosk, sin internet)
    implementation("com.alphacephei:vosk-android:0.3.75")
}
