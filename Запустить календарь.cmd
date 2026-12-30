@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "HOST=127.0.0.1"
set "PORT=3112"
set "TRUSTED_PROXY_IP="
set "ADVENT_DB="
set "URL=http://127.0.0.1:3112/"
curl.exe --silent --fail --max-time 2 "%URL%api/state" >nul 2>nul
if not errorlevel 1 (
  start "" "%URL%"
  exit /b
)
start "Advent" /b node server.cjs
for /L %%i in (1,1,10) do (
  curl.exe --silent --fail --max-time 1 "%URL%api/state" >nul 2>nul
  if not errorlevel 1 (
    start "" "%URL%"
    echo Пока календарь нужен, оставьте это окно открытым.
    pause >nul
    exit /b
  )
  timeout /t 1 /nobreak >nul
)
echo Проверьте, установлен ли Node.js 24 и свободен ли порт 3112.
pause
