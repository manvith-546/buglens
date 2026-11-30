@echo off
setlocal EnableExtensions
title BugLens launcher
cd /d "%~dp0"

echo.
echo  BugLens: starting the AI service, the backend and the web app
echo  ----------------------------------------------------------------
echo.

set "MISSING="

rem ---- Java 17 or newer -------------------------------------------------
where java >nul 2>nul
if errorlevel 1 goto :no_java
set "JV="
for /f "tokens=3" %%v in ('java -version 2^>^&1 ^| findstr /i "version"') do set "JV=%%~v"
set "JMAJ=0"
for /f "delims=." %%a in ("%JV%") do set "JMAJ=%%a"
if %JMAJ% GEQ 17 goto :java_ok
echo  [missing] Java 17 or newer. You have Java %JV%.
echo            Install the JDK 21 from https://adoptium.net and open this window again.
set "MISSING=1"
goto :java_ok
:no_java
echo  [missing] Java 17 or newer. Install the JDK 21 from https://adoptium.net
set "MISSING=1"
:java_ok

rem ---- Python 3.11 or newer ---------------------------------------------
set "BUGLENS_PY="
where py >nul 2>nul
if not errorlevel 1 set "BUGLENS_PY=py -3"
if defined BUGLENS_PY goto :py_found
where python >nul 2>nul
if not errorlevel 1 set "BUGLENS_PY=python"
:py_found
if not defined BUGLENS_PY goto :no_python
%BUGLENS_PY% -c "import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)" >nul 2>nul
if not errorlevel 1 goto :python_ok
:no_python
echo  [missing] Python 3.11 or newer. Install it from https://www.python.org/downloads/
echo            and tick "Add python.exe to PATH" in the installer.
set "MISSING=1"
:python_ok

rem ---- Node.js ----------------------------------------------------------
where npm >nul 2>nul
if not errorlevel 1 goto :node_ok
echo  [missing] Node.js 20 or newer. Install the LTS version from https://nodejs.org
set "MISSING=1"
:node_ok

if defined MISSING goto :fail

rem ---- Maven: use the installed one, or download it once into .tools -------
set "BUGLENS_MVN=mvn"
where mvn >nul 2>nul
if not errorlevel 1 goto :maven_ok
set "BUGLENS_MVN=%~dp0.tools\apache-maven-3.9.9\bin\mvn.cmd"
if exist "%BUGLENS_MVN%" goto :maven_ok
echo  Maven is not installed. Downloading Maven 3.9.9 into the .tools folder, one time only, about 9 MB...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference='SilentlyContinue'; New-Item -ItemType Directory -Force -Path '%~dp0.tools' | Out-Null; Invoke-WebRequest -UseBasicParsing 'https://archive.apache.org/dist/maven/maven-3/3.9.9/binaries/apache-maven-3.9.9-bin.zip' -OutFile '%~dp0.tools\maven.zip'; Expand-Archive -Force '%~dp0.tools\maven.zip' '%~dp0.tools'; Remove-Item '%~dp0.tools\maven.zip'"
if exist "%BUGLENS_MVN%" goto :maven_ok
echo  [error] Maven could not be downloaded. Check your internet connection, or install it from
echo          https://maven.apache.org/download.cgi and add its bin folder to PATH.
goto :fail
:maven_ok

rem ---- Optional settings files ------------------------------------------
if not exist "ai-service\.env" if exist "ai-service\.env.example" copy /y "ai-service\.env.example" "ai-service\.env" >nul

rem ---- Start the three parts, each in its own window ---------------------
start "BugLens AI service - port 8000" cmd /k call "%~dp0scripts\windows\ai-service.bat"
start "BugLens backend - port 8080" cmd /k call "%~dp0scripts\windows\backend.bat"
start "BugLens web app - port 5173" cmd /k call "%~dp0scripts\windows\frontend.bat"

echo  Three windows opened. The first start downloads libraries and can take 5 to 10 minutes.
echo  Waiting for the backend to answer on http://localhost:8080 ...
powershell -NoProfile -Command "$end=(Get-Date).AddMinutes(15); while((Get-Date) -lt $end){ try { Invoke-RestMethod -UseBasicParsing 'http://localhost:8080/api/system/status' -TimeoutSec 3 | Out-Null; exit 0 } catch { Start-Sleep -Seconds 3 } }; exit 1"
if errorlevel 1 goto :slow

start "" "http://localhost:5173"
echo.
echo  BugLens is running: http://localhost:5173
echo  Create an account there. Keep the three windows open; close them to stop BugLens.
echo.
pause
exit /b 0

:slow
echo.
echo  The backend did not answer within 15 minutes.
echo  Look at the window titled "BugLens backend" for the error message.
pause
exit /b 1

:fail
echo.
echo  Install what is missing above, then run start-windows.bat again.
echo  To look around without installing anything else, run start-demo-windows.bat
echo  (it needs only Node.js).
pause
exit /b 1
