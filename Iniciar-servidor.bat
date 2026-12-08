@echo off
chcp 65001 >nul 2>nul
title Nova IA - Servidor local
cd /d "%~dp0"

where python >nul 2>nul
if errorlevel 1 (
  echo.
  echo   No se encontro Python en este computador.
  echo.
  echo   1) Instala Python desde https://www.python.org/downloads/
  echo      (marca la casilla "Add Python to PATH" durante la instalacion)
  echo   2) Vuelve a ejecutar este archivo.
  echo.
  pause
  exit /b 1
)

echo   Iniciando Nova IA...
python server\servidor.py %*
if errorlevel 1 pause
