@echo off
setlocal EnableExtensions
title BugLens demo
cd /d "%~dp0frontend"
where npm >nul 2>nul
if not errorlevel 1 goto :node_ok
echo  The demo needs Node.js 20 or newer. Install the LTS version from https://nodejs.org
pause
exit /b 1
:node_ok
if exist "node_modules" goto :installed
echo  Installing web app packages, first run only...
call npm install
if errorlevel 1 goto :npm_failed
:installed
echo  Starting the demo. Your browser opens at http://localhost:5173 when it is ready.
echo  The demo runs in the browser with sample projects: no Java, Python or database needed.
call npm run dev:demo -- --open
exit /b 0
:npm_failed
echo  npm install failed. Check your internet connection and run this file again.
pause
exit /b 1
