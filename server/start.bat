@echo off
cd /d "%~dp0"
echo Checking yt-dlp installation...
python -m pip show yt-dlp >nul 2>&1
if errorlevel 1 (
    echo Installing yt-dlp...
    python -m pip install -U yt-dlp
)
echo Starting YTDownloader Local Server...
python server.py
pause
