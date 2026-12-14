@echo off
setlocal DisableDelayedExpansion
powershell.exe -NoLogo -NoProfile -File "%~dp0UseThisVersion.ps1"
if errorlevel 1 (
  echo Could not switch Oh My Paseo. Please check the message above.
  pause
  exit /b 1
)
endlocal
