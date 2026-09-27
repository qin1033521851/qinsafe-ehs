$ErrorActionPreference = 'Stop'

$projectRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$gradleBin = Join-Path $projectRoot '.tooling\gradle-8.9\bin\gradle.bat'
$sdkRoot = Join-Path $projectRoot '.tooling\android-sdk'
$androidRoot = Join-Path $projectRoot 'android'
$outputsRoot = Join-Path $projectRoot 'outputs'

if (-not (Test-Path -LiteralPath $gradleBin)) {
    throw 'Project-local Gradle was not found. Run npm run bootstrap:android first.'
}
if (-not (Test-Path -LiteralPath (Join-Path $sdkRoot 'platforms\android-35\android.jar'))) {
    throw 'Android SDK Platform 35 was not found. Run npm run bootstrap:android first.'
}

$env:JAVA_HOME = 'C:\Program Files\Java\jdk-17'
$env:ANDROID_HOME = $sdkRoot
$env:ANDROID_SDK_ROOT = $sdkRoot
if ($env:HTTPS_PROXY) {
    $proxyUri = [System.Uri]$env:HTTPS_PROXY
    $env:GRADLE_OPTS = "$env:GRADLE_OPTS -Dhttps.proxyHost=$($proxyUri.Host) -Dhttps.proxyPort=$($proxyUri.Port) -Dhttp.proxyHost=$($proxyUri.Host) -Dhttp.proxyPort=$($proxyUri.Port)"
    Write-Host "Gradle proxy: $($proxyUri.Host):$($proxyUri.Port)"
}
$sdkForGradle = $sdkRoot.Replace('\', '/')
[System.IO.File]::WriteAllText((Join-Path $androidRoot 'local.properties'), "sdk.dir=$sdkForGradle`n", [System.Text.UTF8Encoding]::new($false))

& npm run build:icons
if ($LASTEXITCODE -ne 0) { throw 'App icon generation failed.' }
& node scripts/sync-android-assets.mjs
if ($LASTEXITCODE -ne 0) { throw 'Android web asset synchronization failed.' }
& $gradleBin -p $androidRoot --no-daemon :app:assembleDebug
if ($LASTEXITCODE -ne 0) { throw 'APK build failed.' }

$sourceApk = Join-Path $androidRoot 'app\build\outputs\apk\debug\app-debug.apk'
if (-not (Test-Path -LiteralPath $sourceApk)) { throw "Build completed but the APK was not found: $sourceApk" }

New-Item -ItemType Directory -Force -Path $outputsRoot | Out-Null
$targetApk = Join-Path $outputsRoot 'QinSafe-EHS-v0.3.1-debug.apk'
Copy-Item -LiteralPath $sourceApk -Destination $targetApk -Force
$stream = [System.IO.File]::OpenRead($targetApk)
try {
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try { $hash = ([System.BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-', '').ToLowerInvariant() }
    finally { $sha.Dispose() }
}
finally { $stream.Dispose() }
[System.IO.File]::WriteAllText("$targetApk.sha256", "$hash  QinSafe-EHS-v0.3.1-debug.apk`n", [System.Text.UTF8Encoding]::new($false))

Write-Host "APK generated: $targetApk"
Write-Host "SHA-256: $hash"
