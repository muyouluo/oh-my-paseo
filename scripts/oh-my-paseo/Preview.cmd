@echo off
setlocal DisableDelayedExpansion
set "OH_MY_PASEO_EXE=%~dp0Oh My Paseo.exe"
if not exist "%OH_MY_PASEO_EXE%" set "OH_MY_PASEO_EXE=%~dp0windows\win-unpacked\Oh My Paseo.exe"
if not exist "%OH_MY_PASEO_EXE%" exit /b 1
if not defined APPDATA exit /b 1
if not defined LOCALAPPDATA exit /b 1
for /f "tokens=1 delims==" %%V in ('set PASEO_ 2^>nul') do set "%%V="
set "PASEO_HOME=%LOCALAPPDATA%\Oh My Paseo\Preview"
set "PASEO_LISTEN=127.0.0.1:18361"
set "PASEO_RELAY_ENABLED=0"
if not exist "%PASEO_HOME%" mkdir "%PASEO_HOME%"
if not exist "%PASEO_HOME%" exit /b 1
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $p=Join-Path $env:PASEO_HOME 'config.json'; if (!(Test-Path -LiteralPath $p)) { $c=@{daemon=@{ listen=$env:PASEO_LISTEN; relay=@{enabled=$false}}}; [IO.File]::WriteAllText($p,($c|ConvertTo-Json -Depth 5)) }; $c=Get-Content -LiteralPath $p -Raw -Encoding UTF8 | ConvertFrom-Json; if ($c.daemon.listen -ne $env:PASEO_LISTEN -or $c.daemon.relay.enabled -ne $false) { throw 'Unexpected preview configuration' }"
if errorlevel 1 exit /b 1
set "PASEO_ELECTRON_USER_DATA_DIR=%APPDATA%\Oh My Paseo Preview"
if not exist "%PASEO_ELECTRON_USER_DATA_DIR%" mkdir "%PASEO_ELECTRON_USER_DATA_DIR%"
if not exist "%PASEO_ELECTRON_USER_DATA_DIR%" exit /b 1
start "" "%OH_MY_PASEO_EXE%"
endlocal
