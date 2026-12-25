plugins {
    id("com.android.application")
}

android {
    namespace = "com.arteknik.app"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.arteknik.app"
        minSdk = 26
        targetSdk = 36
        versionCode = 2
        versionName = "2.0"
    }
    // Aplikasi web yang sama dengan pratinjau di browser.
    sourceSets["main"].assets.directories.add("../web")
    androidResources.ignoreAssetsPattern = "!test.js"
    testOptions {
        unitTests.isIncludeAndroidResources = true
        // Robolectric gagal membuka cache-nya bila folder pengguna Windows mengandung spasi.
        unitTests.all { it.systemProperty("user.home", rootDir.resolve(".gradle/robolectric").path) }
    }
}

dependencies {
    testImplementation("org.robolectric:robolectric:4.18.1")
    testImplementation("junit:junit:4.13.2")
}
