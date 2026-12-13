# Windows local release signing. Keep the identity out of both source and build outputs.
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$InputApk,
    [Parameter(Mandatory = $true)][string]$OutputApk,
    [string]$BuildTools = (Join-Path $env:ANDROID_HOME 'build-tools\36.0.0')
)
$ErrorActionPreference = 'Stop'
$inputPath = (Resolve-Path -LiteralPath $InputApk).Path
$outputPath = [IO.Path]::GetFullPath($OutputApk)
if ($inputPath -eq $outputPath) { throw 'Specify a separate path for the signed APK.' }
$tool = (Resolve-Path -LiteralPath (Join-Path $BuildTools 'lib\apksigner.jar')).Path
$java = (Resolve-Path -LiteralPath (Join-Path $env:JAVA_HOME 'bin\java.exe')).Path
$keytool = (Resolve-Path -LiteralPath (Join-Path $env:JAVA_HOME 'bin\keytool.exe')).Path
$dir = Join-Path $env:LOCALAPPDATA 'Oh My Paseo\Signing'
[void][IO.Directory]::CreateDirectory($dir)
[void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($outputPath))
$keystore = Join-Path $dir 'oh-my-paseo-android.p12'
$passwordFile = Join-Path $dir 'oh-my-paseo-android.dpapi'
if ((Test-Path -LiteralPath $keystore) -xor (Test-Path -LiteralPath $passwordFile)) {
    throw "Incomplete Android identity. Restore the missing signing file in $dir."
}
$priorPassword = $env:OH_MY_PASEO_SIGNING_PASSWORD
try {
    if (!(Test-Path -LiteralPath $keystore)) {
        $bytes = New-Object byte[] 36
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        $env:OH_MY_PASEO_SIGNING_PASSWORD = [Convert]::ToBase64String($bytes)
        $secret = ConvertTo-SecureString -String $env:OH_MY_PASEO_SIGNING_PASSWORD -AsPlainText -Force
        $protected = ConvertFrom-SecureString -SecureString $secret
        & $keytool -genkeypair -alias oh-my-paseo -keystore $keystore -storetype PKCS12 -storepass:env OH_MY_PASEO_SIGNING_PASSWORD -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Oh My Paseo, O=Local Builds' -noprompt
        if ($LASTEXITCODE -ne 0) { throw 'Could not generate the Android signing key.' }
        [IO.File]::WriteAllText($passwordFile, $protected)
    } else {
        $secret = ConvertTo-SecureString -String ([IO.File]::ReadAllText($passwordFile))
        $env:OH_MY_PASEO_SIGNING_PASSWORD = [System.Net.NetworkCredential]::new('', $secret).Password
    }
    & $java -jar $tool sign --ks $keystore --ks-key-alias oh-my-paseo --ks-pass env:OH_MY_PASEO_SIGNING_PASSWORD --v4-signing-enabled false --out $outputPath $inputPath
    if ($LASTEXITCODE -ne 0) { throw 'APK signing failed.' }
} finally {
    $env:OH_MY_PASEO_SIGNING_PASSWORD = $priorPassword
    if ($secret) { $secret.Dispose() }
}
& $java -jar $tool verify --verbose --print-certs $outputPath
if ($LASTEXITCODE -ne 0) { throw 'Signature verification failed.' }
