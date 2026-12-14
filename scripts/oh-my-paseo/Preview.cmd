@echo off
setlocal DisableDelayedExpansion
set "OH_MY_PASEO_EXE=%~dp0Oh My Paseo.exe"
if not exist "%OH_MY_PASEO_EXE%" set "OH_MY_PASEO_EXE=%~dp0windows\win-unpacked\Oh My Paseo.exe"
if not exist "%OH_MY_PASEO_EXE%" exit /b 1
if not defined LOCALAPPDATA exit /b 1
set "OH_MY_PASEO_PREVIEW=1"
start "" "%OH_MY_PASEO_EXE%"
endlocal
