@echo off
rem Abre o app na porta 3333; se ele ja estiver aberto, sai sem abrir outro.
cd /d "%~dp0"
netstat -an -p TCP | findstr /c:"127.0.0.1:3333 " | findstr /c:"0.0.0.0:0" >nul && exit 0
title Financas - porta 3333
if not exist ".next\BUILD_ID" call npm run build
npm start
