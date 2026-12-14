# A per-user signing key for the updater. Only its public modulus is shipped.
[CmdletBinding()]
param([string]$Installer, [int]$Revision, [switch]$Initialize)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$keys = Join-Path $env:LOCALAPPDATA 'Oh My Paseo\Signing'
$secret = Join-Path $keys 'windows-release.dpapi'
$public = Join-Path $PSScriptRoot 'update-key.json'
$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
$rsa = New-Object Security.Cryptography.RSACryptoServiceProvider(3072)
$rsa.PersistKeyInCsp = $false
try {
    if ($Initialize -and !(Test-Path -LiteralPath $public) -and !(Test-Path -LiteralPath $secret)) {
        [void][IO.Directory]::CreateDirectory($keys)
        $protected = [Security.Cryptography.ProtectedData]::Protect($rsa.ExportCspBlob($true), $null, $scope)
        [IO.File]::WriteAllBytes($secret, $protected)
        $modulus = [Convert]::ToBase64String($rsa.ExportParameters($false).Modulus)
        [IO.File]::WriteAllText($public, ('{"modulus":"' + $modulus + '"}' + [Environment]::NewLine))
    }
    $rsa.ImportCspBlob([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($secret), $null, $scope))
    $key = Get-Content -LiteralPath $public -Raw | ConvertFrom-Json
    if ([Convert]::ToBase64String($rsa.ExportParameters($false).Modulus) -cne $key.modulus) { throw 'Wrong Windows signing identity' }
    if ($Initialize) { return }
    if (!$Installer -or $Revision -le 0) { throw 'Specify the installer and revision.' }
    $hash = (Get-FileHash -LiteralPath $Installer -Algorithm SHA256).Hash.ToLowerInvariant()
    $value = [Text.Encoding]::ASCII.GetBytes("Oh My Paseo R$Revision $hash")
    $signature = $rsa.SignData($value, [Security.Cryptography.CryptoConfig]::MapNameToOID('SHA256'))
    [IO.File]::WriteAllBytes("$Installer.sig", $signature)
} finally { $rsa.Dispose() }
