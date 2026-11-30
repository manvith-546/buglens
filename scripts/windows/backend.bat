@echo off
cd /d "%~dp0..\..\backend"
echo Building and starting the backend on http://localhost:8080
echo The first run downloads its libraries and can take several minutes.
echo.
call "%BUGLENS_MVN%" spring-boot:run
echo.
echo The backend stopped. If you see an error above, fix it, close this window and run start-windows.bat again.
