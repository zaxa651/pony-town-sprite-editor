@echo off
cd /d "%~dp0"
python scripts\create-release.py %*
if errorlevel 1 pause
