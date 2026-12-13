@echo off
setlocal
cd /d "%~dp0"
node oh-my-paseo\control.mjs stop
if errorlevel 1 pause
