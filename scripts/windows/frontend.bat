@echo off
cd /d "%~dp0..\..\frontend"
if exist "node_modules" goto :installed
echo Installing web app packages, first run only...
call npm install
if errorlevel 1 goto :failed
:installed
echo Starting the web app on http://localhost:5173
call npm run dev
goto :eof
:failed
echo.
echo [error] npm install failed. Check your internet connection, close this window and run start-windows.bat again.
