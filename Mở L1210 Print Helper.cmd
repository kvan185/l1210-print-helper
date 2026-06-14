@echo off
setlocal

cd /d "%~dp0"

if not exist "node_modules" (
  echo Dang cai dat thu vien lan dau, vui long cho...
  call npm install
  if errorlevel 1 (
    echo.
    echo Cai dat thu vien that bai.
    pause
    exit /b 1
  )
)

call npm start

if errorlevel 1 (
  echo.
  echo Khong mo duoc ung dung.
  pause
)
