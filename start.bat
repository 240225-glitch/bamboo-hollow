@echo off
setlocal EnableExtensions
cd /d "%~dp0"

set "PORT=8080"
set "PY="

where py >nul 2>nul
if not errorlevel 1 set "PY=py"

if not defined PY (
  where python >nul 2>nul
  if not errorlevel 1 set "PY=python"
)

if not defined PY (
  if exist "%ProgramFiles%\Autodesk\Maya2025\bin\mayapy.exe" set "PY=%ProgramFiles%\Autodesk\Maya2025\bin\mayapy.exe"
)

if not defined PY (
  echo.
  echo  [!] 未找到 Python。请安装 Python 3，或直接双击 index.html 之前先启动任意静态服务器。
  echo  [!] Python not found. Install Python 3 or serve this folder with any static server.
  echo.
  pause
  exit /b 1
)

echo  Starting Bamboo Hollow on http://localhost:%PORT%/
"%PY%" serve.py %PORT%
pause
