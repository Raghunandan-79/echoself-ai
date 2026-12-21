@echo off
setlocal EnableExtensions EnableDelayedExpansion
cd /d "%~dp0"
title EchoSelf-AI Project Launcher

set "NO_BROWSER=0"
set "NO_PAUSE=0"
for %%A in (%*) do (
    if /I "%%~A"=="--no-browser" set "NO_BROWSER=1"
    if /I "%%~A"=="--no-pause" set "NO_PAUSE=1"
)

echo ========================================================
echo   EchoSelf-AI Studio - Full Project Launcher
echo ========================================================
echo.

REM 1. Ensure Node dependencies exist
if not exist "node_modules" (
    echo [1/4] Installing JS dependencies...
    where bun >nul 2>&1
    if !errorlevel! equ 0 (
        call bun install
    ) else (
        call npm install
    )
    if !errorlevel! neq 0 (
        echo [ERROR] Failed to install Node dependencies.
        pause
        exit /b 1
    )
)

REM 2. Start Python Local AI Sidecar (Voice Cloning, Whisper STT, YOLOv8s, Lip-Sync) on :8787
netstat -ano | findstr /R /C:":8787 .*LISTENING" >nul 2>&1
if !errorlevel! equ 0 (
    echo [1/4] Python AI Sidecar already listening on http://127.0.0.1:8787
    goto :after_python
)

set "PY_EXE="
if defined LOCAL_PYTHON_PATH if exist "%LOCAL_PYTHON_PATH%" set "PY_EXE=%LOCAL_PYTHON_PATH%"
if not defined PY_EXE if exist "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" set "PY_EXE=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if not defined PY_EXE (
    for /f "delims=" %%P in ('where python 2^>nul') do (
        if not defined PY_EXE set "PY_EXE=%%P"
    )
)

if defined PY_EXE (
    echo [1/4] Starting Python AI Sidecar on http://127.0.0.1:8787...
    start "EchoSelf Python AI Engine (8787)" /min cmd /k ""%PY_EXE%" "%~dp0python\local_voice_server.py""
) else (
    echo [WARN] Python 3.12 not found. Local voice, STT, and YOLOv8 vision sidecar skipped.
)

:after_python

REM 3. Start Next.js Web App & API Server on :3000
netstat -ano | findstr /R /C:":3000 .*LISTENING" >nul 2>&1
if !errorlevel! equ 0 (
    echo [2/4] Next.js App already listening on http://localhost:3000
    goto :wait_web
)

echo [2/4] Starting Next.js App on http://localhost:3000...
where bun >nul 2>&1
if !errorlevel! equ 0 (
    start "EchoSelf Web Server (3000)" /min cmd /k "cd /d "%~dp0" && bun run dev"
) else (
    start "EchoSelf Web Server (3000)" /min cmd /k "cd /d "%~dp0" && node node_modules\next\dist\bin\next dev -p 3000"
)

:wait_web
echo [3/4] Waiting for http://localhost:3000 to be ready...
set /a TRIES=0
:wait_loop
curl.exe -s -o nul --max-time 2 http://127.0.0.1:3000 >nul 2>&1
if !errorlevel! equ 0 goto :web_ready
set /a TRIES+=1
if !TRIES! geq 30 (
    echo [WARN] Web server is still compiling; opening browser anyway...
    goto :web_ready
)
timeout /t 1 /nobreak >nul
goto :wait_loop

:web_ready
echo       Next.js App ready at http://localhost:3000
if "%NO_BROWSER%"=="0" start "" "http://localhost:3000"

REM 4. Open Unity 6000 Project if Editor is installed
set "UNITY_EXE="
if exist "C:\Program Files\Unity\Hub\Editor\6000.3.20f1\Editor\Unity.exe" (
    set "UNITY_EXE=C:\Program Files\Unity\Hub\Editor\6000.3.20f1\Editor\Unity.exe"
) else (
    for /d %%D in ("C:\Program Files\Unity\Hub\Editor\*") do (
        if exist "%%~fD\Editor\Unity.exe" set "UNITY_EXE=%%~fD\Editor\Unity.exe"
    )
)

if defined UNITY_EXE (
    tasklist /FI "IMAGENAME eq Unity.exe" 2>nul | find /I "Unity.exe" >nul 2>&1
    if !errorlevel! equ 0 (
        echo [4/4] Unity Editor is already running.
    ) else (
        echo [4/4] Launching Unity Editor for "%~dp0unity"...
        start "" "%UNITY_EXE%" -projectPath "%~dp0unity"
    )
) else (
    echo [4/4] Unity Editor not installed yet ^(optional for Unity scene^).
    echo       To install Unity 6000: powershell -ExecutionPolicy Bypass -File unity\Installers\Install-Unity6000.ps1
)

echo.
echo ========================================================
echo   All available EchoSelf services are running!
echo   - Web UI ^& API:     http://localhost:3000
echo   - Local AI Sidecar: http://127.0.0.1:8787
if defined UNITY_EXE echo   - Unity Project:    %~dp0unity
echo ========================================================
echo.
echo Keep the minimized server windows open while using EchoSelf.
if "%NO_PAUSE%"=="0" pause
endlocal
exit /b 0
