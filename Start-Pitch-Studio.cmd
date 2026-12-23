@echo off
cd /d "%~dp0"
echo Starting EchoSelf at http://localhost:3000
echo Keep this window open while using Pitch Studio.
call npm run dev
if errorlevel 1 pause
