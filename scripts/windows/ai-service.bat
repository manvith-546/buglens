@echo off
cd /d "%~dp0..\..\ai-service"
if exist ".venv\Scripts\python.exe" goto :venv_ok
echo Creating a Python environment, first run only...
%BUGLENS_PY% -m venv .venv
if errorlevel 1 goto :failed
:venv_ok
echo Installing Python packages. The first run takes a minute or two...
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -q -r requirements.txt
if errorlevel 1 goto :failed
echo.
echo Starting the AI service on http://localhost:8000
".venv\Scripts\python.exe" -m uvicorn app.main:app --port 8000
goto :eof
:failed
echo.
echo [error] The AI service could not be set up. Read the message above, fix it, then close
echo this window and run start-windows.bat again.
