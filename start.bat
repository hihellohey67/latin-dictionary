@echo off
rem Starts the Latin dictionary on http://localhost:8770 and opens it in your browser.
cd /d "%~dp0"
start "" cmd /c "timeout /t 1 >nul & start http://localhost:8770/"
python -m http.server 8770 --bind 127.0.0.1
