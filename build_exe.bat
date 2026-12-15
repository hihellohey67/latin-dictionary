@echo off
rem Rebuilds "Lexicon Latinum.exe" (+ _internal\) from desktop.py. Needs Python 3.12.
cd /d "%~dp0"
if not exist "%TEMP%\lexicon-build\venv" (
  py -3.12 -m venv "%TEMP%\lexicon-build\venv"
  "%TEMP%\lexicon-build\venv\Scripts\python.exe" -m pip install pywebview pyinstaller
)
"%TEMP%\lexicon-build\venv\Scripts\python.exe" -m PyInstaller --noconfirm --windowed --name "Lexicon Latinum" --icon "%~dp0icon.ico" --distpath "%TEMP%\lexicon-build\dist" --workpath "%TEMP%\lexicon-build\work" --specpath "%TEMP%\lexicon-build" desktop.py || exit /b 1
rmdir /s /q _internal 2>nul
xcopy /e /i /q /y "%TEMP%\lexicon-build\dist\Lexicon Latinum\_internal" _internal >nul
copy /y "%TEMP%\lexicon-build\dist\Lexicon Latinum\Lexicon Latinum.exe" . >nul
echo Done.
