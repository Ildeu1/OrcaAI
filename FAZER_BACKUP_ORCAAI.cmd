@echo off
setlocal
cd /d "%~dp0"
echo ORCA.AI - BACKUP DO BANCO LOCAL
echo.
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js nao encontrado neste terminal. Verifique a instalacao.
  pause
  exit /b 1
)
node backup.mjs
if errorlevel 1 (echo Falha no backup. Consulte a mensagem acima.)
echo.
pause
