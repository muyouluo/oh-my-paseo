# Local build. Native project generation is confined to a separate short staging path.
[CmdletBinding()]
param(
    [ValidateSet('Windows', 'Android', 'Web', 'All')][string]$Target = 'All',
    [string]$ToolchainRoot,
    [ValidatePattern('^oh-my-paseo(?:-[a-z0-9]+)*$')][string]$Edition,
    [switch]$Candidate,
    [switch]$RebuildDeps,
    [switch]$SkipZip
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
if (!$ToolchainRoot) { $ToolchainRoot = Join-Path ([IO.Path]::GetPathRoot($root)) 'Ubu26' }
$tools = [IO.Path]::GetFullPath($ToolchainRoot)
$manifest = Join-Path $root 'packages\app\oh-my-paseo.json'
$revision = (Get-Content -LiteralPath $manifest -Raw -Encoding UTF8 | ConvertFrom-Json).revision
if ($revision -isnot [int] -and $revision -isnot [long]) { throw 'Invalid revision' }
if ($revision -lt 1 -or $revision -gt 2098999999) { throw 'Invalid revision' }
if ($Candidate -and $Edition) { throw 'Choose either -Candidate or -Edition' }
if ($Candidate) { $Edition = "oh-my-paseo-candidate$revision" }
if (!$Edition) { $Edition = 'oh-my-paseo-dev' }
# Installed clients scan r<N> directories. Only promote verified files after publication.
if ($Edition -match '^oh-my-paseo-r\d+$') { throw 'Published updates are read-only. Use -Candidate to stage a release.' }
if ($Edition -match '^oh-my-paseo-candidate(\d+)$' -and $Matches[1] -ne "$revision") { throw 'Candidate must match packages/app/oh-my-paseo.json' }
$output = Join-Path (Join-Path $root 'artifacts') $Edition
[void][IO.Directory]::CreateDirectory($output)
$prefix = Join-Path $output "Oh-My-Paseo-r$revision"
$previous = @{}
function Set-BuildEnvironment([string]$Name, [string]$Value) {
    if (!$previous.ContainsKey($Name)) { $previous[$Name] = [Environment]::GetEnvironmentVariable($Name) }
    [Environment]::SetEnvironmentVariable($Name, $Value, 'Process')
}
function Invoke-BuildCommand([string]$Program) {
    & $Program @args
    if ($LASTEXITCODE -ne 0) { throw "$Program exited with code $LASTEXITCODE in $PWD" }
}
function Export-OhMyPaseoRenderer([string]$Platform, [string]$Directory) {
    Set-BuildEnvironment PASEO_WEB_PLATFORM $Platform
    Set-BuildEnvironment NODE_ENV production
    Set-BuildEnvironment EXPO_OFFLINE 1
    Push-Location -LiteralPath (Join-Path $root 'packages\app')
    try {
        Invoke-BuildCommand node ..\..\node_modules\expo\bin\cli export --platform web --max-workers 6 --output-dir $Directory
        Invoke-BuildCommand node "$PSScriptRoot\brand-web.mjs" $Directory
    } finally { Pop-Location }
}
function Build-OhMyPaseoAndroid {
    if ($tools.Contains(' ') -or $tools.Length -gt 24) { throw 'Use a short toolchain directory without spaces for Android CMake.' }
    $jdk = Join-Path $tools 'jdk-21.0.13.1+2'
    if (!(Test-Path -LiteralPath $jdk)) { $jdk = $env:JAVA_HOME }
    $sdk = Join-Path $tools 'sdk'
    if (!(Test-Path -LiteralPath $sdk)) { $sdk = $env:ANDROID_HOME }
    if (!$jdk -or !(Test-Path -LiteralPath "$jdk\bin\javac.exe")) { throw 'JDK 21 is required. See scripts/oh-my-paseo/README.md.' }
    if (!$sdk -or !(Test-Path -LiteralPath "$sdk\build-tools\36.0.0\lib\apksigner.jar")) { throw 'Missing Android SDK or Build Tools 36.0.0.' }
    Set-BuildEnvironment JAVA_HOME $jdk
    Set-BuildEnvironment JAVA_TOOL_OPTIONS '-Dfile.encoding=UTF-8 -XX:ActiveProcessorCount=4 -XX:HeapBaseMinAddress=40g'
    Set-BuildEnvironment CMAKE_BUILD_PARALLEL_LEVEL 3
    Set-BuildEnvironment ANDROID_HOME $sdk
    Set-BuildEnvironment ANDROID_SDK_ROOT $sdk
    Set-BuildEnvironment ANDROID_USER_HOME (Join-Path $tools 'android-user')
    Set-BuildEnvironment GRADLE_USER_HOME (Join-Path $tools 'g')
    Set-BuildEnvironment GRADLE_OPTS '-Dorg.gradle.internal.http.connectionTimeout=90000 -Dorg.gradle.internal.http.socketTimeout=160000'
    Set-BuildEnvironment Path "$jdk\bin;$sdk\platform-tools;$env:Path"
    Set-BuildEnvironment PASEO_WEB_PLATFORM ''
    Set-BuildEnvironment EXPO_NO_GIT_STATUS 1
    Set-BuildEnvironment EXPO_OFFLINE ''
    Set-BuildEnvironment NODE_ENV ''
    Set-BuildEnvironment ELECTRON_SKIP_BINARY_DOWNLOAD 1
    Set-BuildEnvironment LEFTHOOK 0
    $stage = Invoke-BuildCommand node "$PSScriptRoot\stage-android.mjs" $tools
    Write-Host "Building Android in $stage"
    Push-Location -LiteralPath $stage
    try {
        $marker = Join-Path $stage '.oh-my-paseo-deps-ready'
        if ($RebuildDeps -or !(Test-Path -LiteralPath $marker) -or !(Test-Path -LiteralPath 'node_modules\expo\bin\cli')) {
            if (Test-Path -LiteralPath $marker) { Remove-Item -LiteralPath $marker }
            Invoke-BuildCommand npm.cmd ci --include=dev --no-audit --no-fund --prefer-offline
            [IO.File]::WriteAllText($marker, 'ok')
        }
        $camera = 'packages\app\node_modules\expo-camera\android\src\main\java\expo\modules\camera\CameraViewModule.kt'
        if (!(Select-String -LiteralPath $camera -SimpleMatch 'bundled image analyzer' -Quiet)) {
            throw 'Missing offline QR patch. Verify the expo-camera dependency and postinstall patches.'
        }
        Invoke-BuildCommand npm.cmd run build:app-deps
        Set-BuildEnvironment NODE_ENV production
        Set-Location -LiteralPath "$stage\packages\app"
        $nativeMarker = Join-Path $stage '.oh-my-paseo-native-ready'
        if (!(Test-Path -LiteralPath $nativeMarker) -or [IO.File]::ReadAllText($nativeMarker) -ne "$revision" -or !(Test-Path -LiteralPath 'android\gradlew.bat')) {
            Invoke-BuildCommand node ..\..\node_modules\expo\bin\cli prebuild --platform android --no-install --clean
            [IO.File]::WriteAllText($nativeMarker, "$revision")
        }
        Set-Location -LiteralPath "$stage\packages\app\android"
        $gradle = Join-Path $tools 'gradle-9.3.1\bin\gradle.bat'
        if (!(Test-Path -LiteralPath $gradle)) { $gradle = '.\gradlew.bat' }
        Invoke-BuildCommand $gradle :app:createBundleReleaseJsAndAssets --rerun :app:assembleRelease --console=plain --no-daemon --max-workers=2 '-Dorg.gradle.parallel=false' '-PreactNativeArchitectures=arm64-v8a,x86_64' '-Pkotlin.compiler.execution.strategy=in-process'
        & "$PSScriptRoot\sign-android.ps1" -InputApk '.\app\build\outputs\apk\release\app-release.apk' -OutputApk "$prefix-android.apk"
        Get-FileHash -LiteralPath "$prefix-android.apk" -Algorithm SHA256
    } finally { Pop-Location }
}
function Build-OhMyPaseoWindows {
    $portable = Join-Path $output 'windows\win-unpacked'
    $exe = Join-Path $portable 'Oh My Paseo.exe'
    if (Get-Process -Name 'Oh My Paseo' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }) {
        throw 'Close this build of Oh My Paseo before repackaging it. Other copies can stay open.'
    }
    # The CLI and packaged daemon must match the renderer, including same-revision fixes.
    Invoke-BuildCommand npm.cmd run build:server
    if (!(Test-Path -LiteralPath 'node_modules\electron\dist\electron.exe')) {
        Set-BuildEnvironment ELECTRON_SKIP_BINARY_DOWNLOAD ''
        Invoke-BuildCommand node node_modules\electron\install.js
    }
    Export-OhMyPaseoRenderer electron "$root\.dev\oh-my-paseo-ui\dist-electron"
    Set-BuildEnvironment OH_MY_PASEO_EDITION $Edition
    Set-BuildEnvironment CSC_IDENTITY_AUTO_DISCOVERY false
    Set-BuildEnvironment PASEO_DESKTOP_SMOKE 0
    Push-Location -LiteralPath (Join-Path $root 'packages\desktop')
    try {
        Invoke-BuildCommand npm.cmd run build:main
        Invoke-BuildCommand ..\..\node_modules\.bin\electron-builder.cmd --config electron-builder.oh-my-paseo.cjs --win dir --x64 --publish never
    } finally { Pop-Location }
    if (!(Test-Path -LiteralPath $exe)) { throw 'The packaged EXE was not found.' }
    Copy-Item -LiteralPath "$root\LICENSE" -Destination "$portable\LICENSE.paseo.txt" -Force
    Copy-Item -LiteralPath "$PSScriptRoot\NOTICE.txt" -Destination "$portable\NOTICE.oh-my-paseo.txt" -Force
    $preview = [IO.File]::ReadAllLines("$PSScriptRoot\Preview.cmd")
    [IO.File]::WriteAllLines("$portable\Preview.cmd", $preview, [Text.Encoding]::ASCII)
    Copy-Item -LiteralPath "$portable\Preview.cmd" -Destination "$output\Preview.cmd" -Force
    Copy-Item -LiteralPath "$PSScriptRoot\UseThisVersion.cmd","$PSScriptRoot\UseThisVersion.ps1" -Destination $portable -Force
    Copy-Item -LiteralPath $manifest -Destination "$portable\oh-my-paseo.json" -Force
    Write-Host "Windows app: $exe"
    if (!$SkipZip) {
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $zip = "$prefix-windows-x64.zip"
        $tmp = "$zip.$PID.tmp"
        [IO.Compression.ZipFile]::CreateFromDirectory($portable, $tmp, [IO.Compression.CompressionLevel]::Fastest, $true)
        Move-Item -LiteralPath $tmp -Destination $zip -Force
        Get-FileHash -LiteralPath $zip -Algorithm SHA256
        & "$PSScriptRoot\windows\build.ps1" -Zip $zip -Revision $revision
    }
}
Push-Location -LiteralPath $root
try {
    Copy-Item -LiteralPath "$root\LICENSE" -Destination "$output\LICENSE.paseo.txt" -Force
    Copy-Item -LiteralPath "$PSScriptRoot\NOTICE.txt" -Destination "$output\NOTICE.oh-my-paseo.txt" -Force
    Set-BuildEnvironment CI 1
    Set-BuildEnvironment EXPO_NO_TELEMETRY 1
    Set-BuildEnvironment EXPO_NO_DOTENV 1
    Set-BuildEnvironment NODE_OPTIONS '--max-old-space-size=12288'
    Set-BuildEnvironment APP_VARIANT oh-my-paseo
    Set-BuildEnvironment EXPO_PUBLIC_OH_MY_PASEO_BUILD 1
    Set-BuildEnvironment PASEO_FDROID_BUILD 0
    Set-BuildEnvironment PASEO_WATCHDOG_BUILD 0
    Set-BuildEnvironment PASEO_PROFILE_BUILD 0
    if ($Target -ne 'Android') {
        if (!(Test-Path -LiteralPath 'node_modules\expo\bin\cli')) { throw 'Run npm ci --include=dev in the project root once before this build.' }
        Set-BuildEnvironment NODE_ENV ''
        Invoke-BuildCommand npm.cmd run build:app-deps
        if ($Target -in 'Windows','All') { Build-OhMyPaseoWindows }
        if ($Target -in 'Web','All') {
            Export-OhMyPaseoRenderer '' "$output\web"
            if (!$SkipZip) {
                Add-Type -AssemblyName System.IO.Compression.FileSystem
                $zip = "$prefix-web.zip"
                $tmp = "$zip.$PID.tmp"
                [IO.Compression.ZipFile]::CreateFromDirectory("$output\web", $tmp, [IO.Compression.CompressionLevel]::Fastest, $false)
                Move-Item -LiteralPath $tmp -Destination $zip -Force
                Get-FileHash -LiteralPath $zip -Algorithm SHA256
            }
        }
    }
    if ($Target -in 'Android','All') { Build-OhMyPaseoAndroid }
} finally {
    Pop-Location
    foreach ($name in $previous.Keys) { [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process') }
}
