$ErrorActionPreference = 'Stop'

$projectRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$toolingRoot = Join-Path $projectRoot '.tooling'
$sdkRoot = Join-Path $toolingRoot 'android-sdk'
$downloadsRoot = Join-Path $toolingRoot 'downloads'
$cmdlineArchive = Join-Path $downloadsRoot 'commandlinetools-win-15859902_latest.zip'
$cmdlineUrl = 'https://dl.google.com/android/repository/commandlinetools-win-15859902_latest.zip'
$cmdlineSha256 = '90ae805d20434428bffcb699c290860f19bb5f66a67e6b330067e3de801fb04a'
$gradleArchive = Join-Path $downloadsRoot 'gradle-8.9-bin.zip'
$gradleUrl = 'https://services.gradle.org/distributions/gradle-8.9-bin.zip'
$gradleShaUrl = 'https://services.gradle.org/distributions/gradle-8.9-bin.zip.sha256'
$gradleShaPath = Join-Path $downloadsRoot 'gradle-8.9-bin.zip.sha256'
$gradleRoot = Join-Path $toolingRoot 'gradle-8.9'
$javaHome = 'C:\Program Files\Java\jdk-17'

if (-not (Test-Path -LiteralPath (Join-Path $javaHome 'bin\java.exe'))) {
    throw 'JDK 17 was not found at C:\Program Files\Java\jdk-17.'
}

New-Item -ItemType Directory -Force -Path $toolingRoot, $downloadsRoot, $sdkRoot | Out-Null

function Get-Sha256 {
    param([string]$Path)
    $stream = [System.IO.File]::OpenRead($Path)
    try {
        $sha = [System.Security.Cryptography.SHA256]::Create()
        try { return ([System.BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-', '').ToLowerInvariant() }
        finally { $sha.Dispose() }
    }
    finally { $stream.Dispose() }
}

function Get-VerifiedArchive {
    param([string]$Uri, [string]$Path, [string]$ExpectedSha256)
    $needsDownload = -not (Test-Path -LiteralPath $Path)
    if (-not $needsDownload) {
        $existingHash = Get-Sha256 -Path $Path
        $needsDownload = $existingHash -ne $ExpectedSha256.ToLowerInvariant()
    }
    if ($needsDownload) {
        Write-Host "Downloading $Uri"
        $curlArgs = @('-L', '--fail', '--ssl-no-revoke', '--retry', '3', '--retry-delay', '2', '--output', $Path)
        if (Test-Path -LiteralPath $Path) { $curlArgs += @('--continue-at', '-') }
        $curlArgs += $Uri
        & curl.exe @curlArgs
        if ($LASTEXITCODE -eq 33) {
            Remove-Item -LiteralPath $Path -Force
            & curl.exe -L --fail --ssl-no-revoke --retry 3 --retry-delay 2 --output $Path $Uri
        }
        if ($LASTEXITCODE -ne 0) { throw "Download failed: $Uri" }
    }
    $actual = Get-Sha256 -Path $Path
    if ($actual -ne $ExpectedSha256.ToLowerInvariant()) {
        throw "Archive checksum failed: $Path`nExpected: $ExpectedSha256`nActual: $actual"
    }
}

$sdkManager = Join-Path $sdkRoot 'cmdline-tools\latest\bin\sdkmanager.bat'
if (-not (Test-Path -LiteralPath $sdkManager)) {
    Get-VerifiedArchive -Uri $cmdlineUrl -Path $cmdlineArchive -ExpectedSha256 $cmdlineSha256
    $extractRoot = Join-Path $toolingRoot 'cmdline-tools-extract'
    $resolvedExtract = [System.IO.Path]::GetFullPath($extractRoot)
    if (-not $resolvedExtract.StartsWith($toolingRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Refusing to clean a tooling directory outside the project: $resolvedExtract"
    }
    if (Test-Path -LiteralPath $resolvedExtract) { Remove-Item -LiteralPath $resolvedExtract -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $resolvedExtract | Out-Null
    & tar.exe -xf $cmdlineArchive -C $resolvedExtract
    if ($LASTEXITCODE -ne 0) { throw 'Android command-line tools extraction failed.' }
    New-Item -ItemType Directory -Force -Path (Join-Path $sdkRoot 'cmdline-tools') | Out-Null
    Move-Item -LiteralPath (Join-Path $resolvedExtract 'cmdline-tools') -Destination (Join-Path $sdkRoot 'cmdline-tools\latest')
    Remove-Item -LiteralPath $resolvedExtract -Recurse -Force
}

$env:JAVA_HOME = $javaHome
$env:ANDROID_HOME = $sdkRoot
$env:ANDROID_SDK_ROOT = $sdkRoot
if ($env:HTTPS_PROXY) {
    $proxyUri = [System.Uri]$env:HTTPS_PROXY
    $env:GRADLE_OPTS = "$env:GRADLE_OPTS -Dhttps.proxyHost=$($proxyUri.Host) -Dhttps.proxyPort=$($proxyUri.Port) -Dhttp.proxyHost=$($proxyUri.Host) -Dhttp.proxyPort=$($proxyUri.Port)"
    Write-Host "Gradle proxy: $($proxyUri.Host):$($proxyUri.Port)"
}
$licenseAnswers = 1..30 | ForEach-Object { 'y' }
$licenseAnswers | & $sdkManager --sdk_root=$sdkRoot --licenses | Out-Host
if ($LASTEXITCODE -ne 0) { throw 'Android SDK license acceptance failed.' }
$sdkInstalled = $false
for ($attempt = 1; $attempt -le 4; $attempt++) {
    Write-Host "Installing Android SDK components (attempt $attempt of 4)"
    & $sdkManager --sdk_root=$sdkRoot 'platform-tools' 'platforms;android-35' 'build-tools;35.0.0'
    if ($LASTEXITCODE -eq 0) {
        $sdkInstalled = $true
        break
    }
    if ($attempt -lt 4) { Start-Sleep -Seconds 2 }
}
if (-not $sdkInstalled) { throw 'Android SDK component installation failed after 4 attempts.' }

if (-not (Test-Path -LiteralPath (Join-Path $gradleRoot 'bin\gradle.bat'))) {
    & curl.exe -L --fail --ssl-no-revoke --retry 3 --retry-delay 2 --output $gradleShaPath $gradleShaUrl
    if ($LASTEXITCODE -ne 0) { throw 'Gradle checksum download failed.' }
    $gradleExpected = [System.IO.File]::ReadAllText($gradleShaPath).Trim().ToLowerInvariant()
    Get-VerifiedArchive -Uri $gradleUrl -Path $gradleArchive -ExpectedSha256 $gradleExpected
    & tar.exe -xf $gradleArchive -C $toolingRoot
    if ($LASTEXITCODE -ne 0) { throw 'Gradle extraction failed.' }
}

$sdkForGradle = $sdkRoot.Replace('\', '/')
[System.IO.File]::WriteAllText((Join-Path $projectRoot 'android\local.properties'), "sdk.dir=$sdkForGradle`n", [System.Text.UTF8Encoding]::new($false))
$gradleBin = Join-Path $gradleRoot 'bin\gradle.bat'
& $gradleBin -p (Join-Path $projectRoot 'android') wrapper --gradle-version 8.9 --distribution-type bin
if ($LASTEXITCODE -ne 0) { throw 'Gradle Wrapper generation failed.' }

& (Join-Path $PSScriptRoot 'build-apk.ps1')
