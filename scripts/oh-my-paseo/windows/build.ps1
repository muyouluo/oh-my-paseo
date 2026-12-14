param([Parameter(Mandatory)][string]$Zip, [Parameter(Mandatory)][int]$Revision)
$ErrorActionPreference = 'Stop'
$dir = Split-Path $Zip -Parent
$installer = Join-Path $dir "Oh-My-Paseo-r$Revision-setup.exe"
$stamp = Join-Path $dir 'InstallerStamp.cs'
$hash = (Get-FileHash -LiteralPath $Zip -Algorithm SHA256).Hash
[IO.File]::WriteAllText($stamp, "internal static class Build { internal const int Revision = $Revision; internal const string Hash = ""$hash""; }")
$csc = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$icon = (Resolve-Path -LiteralPath "$PSScriptRoot\..\..\..\packages\desktop\assets\oh-my-paseo.ico").Path
& $csc /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "/win32icon:$icon" "/out:$installer" "/resource:$Zip,windows.zip" "$PSScriptRoot\Setup.cs" $stamp
if ($LASTEXITCODE) { throw 'Windows installer compilation failed.' }
& "$PSScriptRoot\sign.ps1" -Installer $installer -Revision $Revision
Write-Host "Windows setup: $installer"
