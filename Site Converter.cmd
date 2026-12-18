@echo off
rem Double-click to start Site Converter from this folder. Needs nothing installed:
rem if Node.js is missing or too old it asks once and downloads a private, verified copy.
setlocal
title Site Converter
cd /d "%~dp0"
set "SC_OUT=%TEMP%\site-converter-node-%RANDOM%%RANDOM%.txt"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\launcher\ensure-node.ps1" -Root "%~dp0." -OutFile "%SC_OUT%"
if errorlevel 1 goto fail
set /p NODE_EXE=<"%SC_OUT%"
del "%SC_OUT%" >nul 2>&1
for %%d in ("%NODE_EXE%") do set "NODE_DIR=%%~dpd"
set "PATH=%NODE_DIR%;%PATH%"

if exist "%~dp0dist\cli.js" goto run
echo First start: getting Site Converter ready. This takes a few minutes, only once...
if not exist "%~dp0node_modules\" (
  call "%NODE_DIR%npm.cmd" ci --no-audit --no-fund --loglevel=error || goto fail
)
set "SC_LOG=%TEMP%\site-converter-build.log"
call "%NODE_DIR%npm.cmd" run build >"%SC_LOG%" 2>&1
if errorlevel 1 (
  rem packages installed earlier with an older Node can be incomplete: reinstall once
  call "%NODE_DIR%npm.cmd" ci --no-audit --no-fund --loglevel=error || goto fail
  call "%NODE_DIR%npm.cmd" run build >"%SC_LOG%" 2>&1 || (type "%SC_LOG%" & goto fail)
)
echo Ready.
echo.

:run
"%NODE_EXE%" "%~dp0dist\cli.js" %*
set "SC_CODE=%errorlevel%"
if "%~1"=="" pause
exit /b %SC_CODE%

:fail
if exist "%SC_OUT%" del "%SC_OUT%" >nul 2>&1
echo.
echo Site Converter could not start. See the message above.
pause
exit /b 1
