@echo off
setlocal
cd /d "%~dp0"
node scripts\oh-my-paseo\local-web.mjs --open
if errorlevel 1 pause
