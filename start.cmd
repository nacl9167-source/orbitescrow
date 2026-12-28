@echo off
setlocal
cd /d "%~dp0"
if not exist "ORBITESCROW.html" (
  echo Missing ORBITESCROW.html. Extract the complete archive or run npm run build.
  pause
  exit /b 1
)
start "" "%~dp0ORBITESCROW.html"
