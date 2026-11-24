@echo off
setlocal
cd /d "%~dp0"
title Orça.AI - Testes locais V1.3
where node >nul 2>&1
if errorlevel 1 (
 echo Node.js nao foi localizado neste terminal.
 pause
 exit /b 1
)
node testes.mjs
if errorlevel 1 goto falha
node testes_v12.mjs
if errorlevel 1 goto falha
node testes_v13.mjs
if errorlevel 1 goto falha
echo.
echo TESTES LOCAIS APROVADOS. Nenhum Pix ou chamada de IA real foi efetuado.
pause
exit /b 0
:falha
echo.
echo EXISTE UMA FALHA. Fotografe apenas a mensagem de erro, sem credenciais.
pause
exit /b 1
