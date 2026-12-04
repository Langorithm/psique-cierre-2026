@echo off
rem Abre la presentacion: prende el servidor local (ventana minimizada) y la abre en el navegador.
start "Presentacion Psique" /min powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0servidor.ps1"
timeout /t 2 /nobreak >nul
start "" "http://localhost:8765/"
