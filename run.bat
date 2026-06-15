@echo off
title CaptainSolo JobScout
color 0B

echo ====================================================
echo               CAPTAINSOLO JOBSCOUT LAUNCHER
echo ====================================================
echo.

cd /d "%~dp0"

rem Check if Python is installed
python --version >nul 2>&1
if errorlevel 1 goto nopython

rem Create virtual environment if it doesn't exist
if exist ".venv" goto activatevenv
echo [INFO] Creating Python virtual environment (.venv)...
python -m venv .venv
if errorlevel 1 goto venvfail

:activatevenv
echo [INFO] Activating virtual environment...
call .venv\Scripts\activate.bat

echo [INFO] Upgrading pip...
python -m pip install --upgrade pip

echo [INFO] Installing/Updating python-jobspy and dependencies...
pip install -U python-jobspy playwright
if errorlevel 1 goto pipfail

echo [INFO] Checking / Installing Playwright browser driver (Chromium)...
playwright install chromium
if errorlevel 1 goto playwrightfail

echo.
echo ====================================================
echo [SUCCESS] Setup complete. Launching server...
echo Server running at: http://localhost:8080
echo Press Ctrl+C in this window to stop the server.
echo ====================================================
echo.

start http://localhost:8080
python server.py 8080
goto end

:nopython
echo [ERROR] Python is not installed or not in PATH!
echo Please install Python 3.10+ and try again.
pause
exit /b 1

:venvfail
echo [ERROR] Failed to create virtual environment!
pause
exit /b 1

:pipfail
echo [ERROR] Failed to install python dependencies!
pause
exit /b 1

:playwrightfail
echo [ERROR] Failed to install Playwright browser driver!
pause
exit /b 1

:end
pause
