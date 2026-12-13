@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
node oh-my-paseo\control.mjs start
if errorlevel 1 goto done
start "" "http://127.0.0.1:18371/"
node oh-my-paseo\control.mjs pair --window
if not errorlevel 1 exit /b 0
:done
pause
