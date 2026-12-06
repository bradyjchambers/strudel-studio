@echo off
setlocal EnableExtensions

cd /d "%~dp0"
set "PATH=C:\Program Files\nodejs;%APPDATA%\npm;%PATH%"

set "NODE_EXE=node"
if exist "C:\Program Files\nodejs\node.exe" set "NODE_EXE=C:\Program Files\nodejs\node.exe"

set "APP_URL=http://localhost:5173/"

rem Locate Edge or Chrome for standalone desktop app window mode
set "BROWSER="
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "BROWSER=%LocalAppData%\Google\Chrome\Application\chrome.exe"

rem If Vite is already listening on 5173, just open the window immediately
netstat -ano | findstr ":5173 " | findstr "LISTENING" >nul 2>&1
if not errorlevel 1 (
    echo STRUDEL STUDIO is already running at %APP_URL%
    call :OpenAppWindow
    exit /b 0
)

if not exist "node_modules\vite\bin\vite.js" (
    echo Installing dependencies for STRUDEL STUDIO...
    call npm install
    if errorlevel 1 (
        echo.
        echo Failed to install dependencies. Press any key to close.
        pause >nul
        exit /b 1
    )
)

echo Launching STRUDEL STUDIO on %APP_URL% ...
if defined BROWSER (
    start "" cmd /c "ping -n 3 127.0.0.1 >nul && start "" "%BROWSER%" --app=%APP_URL% --no-first-run"
) else (
    start "" cmd /c "ping -n 3 127.0.0.1 >nul && start "" "%APP_URL%""
)

"%NODE_EXE%" "%~dp0node_modules\vite\bin\vite.js" --port 5173 --strictPort
if errorlevel 1 (
    echo.
    echo STRUDEL STUDIO exited with an error. Press any key to close.
    pause >nul
    exit /b 1
)
exit /b 0

:OpenAppWindow
if defined BROWSER (
    start "" "%BROWSER%" --app=%APP_URL% --no-first-run
) else (
    start "" "%APP_URL%"
)
exit /b 0
