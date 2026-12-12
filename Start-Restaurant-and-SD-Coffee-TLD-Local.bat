@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title Restaurant and SD Coffee TLD Local Server Launcher

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js is not installed. Please install Node.js 22 LTS from https://nodejs.org
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing dependencies first...
  call npm install --legacy-peer-deps --no-audit --no-fund
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

if not exist "dist\index.html" (
  echo Building app first...
  call npm run build
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

netsh advfirewall firewall show rule name="Restaurant and SD Coffee TLD LAN 4173" >nul 2>&1
if errorlevel 1 (
  echo Allowing Shop Wi-Fi / USB wireless tablets through Windows Firewall ^(TCP 4173^)...
  netsh advfirewall firewall add rule name="Restaurant and SD Coffee TLD LAN 4173" dir=in action=allow protocol=TCP localport=4173 profile=any >nul 2>&1
  if errorlevel 1 (
    powershell -NoProfile -Command "try { Start-Process netsh -ArgumentList 'advfirewall firewall add rule name=\"Restaurant and SD Coffee TLD LAN 4173\" dir=in action=allow protocol=TCP localport=4173 profile=any' -Verb RunAs -Wait } catch {}" >nul 2>&1
  )
)

node -e "require('http').get('http://127.0.0.1:4173/api/network-info', r => process.exit(r.statusCode===200?0:1)).on('error', () => process.exit(1))" >nul 2>&1
if errorlevel 1 (
  node -e "require('http').get('http://127.0.0.1:4173', r => process.exit(r.statusCode===200?0:1)).on('error', () => process.exit(1))" >nul 2>&1
  if errorlevel 1 (
    echo Starting Restaurant and SD Coffee TLD local server on http://localhost:4173 ...
    if exist "server.mjs" (
      start "Restaurant and SD Coffee TLD Server" /min cmd /c "set PORT=4173&& node server.mjs"
    ) else if exist "node_modules\.bin\vite.cmd" (
      start "Restaurant and SD Coffee TLD Server" /min cmd /c "call node_modules\.bin\vite.cmd preview --port 4173 --host --bypass-lock"
    ) else (
      start "Restaurant and SD Coffee TLD Server" /min cmd /c "call npx vite preview --port 4173 --host --bypass-lock"
    )
  )
)

set /a "WAIT_COUNT=0"
:WAIT_LOOP
node -e "require('http').get('http://127.0.0.1:4173', r => process.exit(r.statusCode===200?0:1)).on('error', () => process.exit(1))" >nul 2>&1
if not errorlevel 1 goto :OPEN_BROWSER
set /a "WAIT_COUNT+=1"
if %WAIT_COUNT% GEQ 15 goto :OPEN_BROWSER
ping -n 2 127.0.0.1 >nul
goto :WAIT_LOOP

:OPEN_BROWSER
set "CHROME_EXE="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined CHROME_EXE if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined CHROME_EXE if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if not defined CHROME_EXE if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "CHROME_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not defined CHROME_EXE if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "CHROME_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"

if defined CHROME_EXE (
  start "" "!CHROME_EXE!" --app=http://localhost:4173
) else (
  start "" "http://localhost:4173"
)
exit /b 0
