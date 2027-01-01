@echo off
cd /d "%~dp0"
py -3 arena_server.py --open
if errorlevel 1 pause
