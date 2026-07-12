@echo off
setlocal
title NSHXMB Local Tool
cd /d "%~dp0"

where npm.cmd >nul 2>nul
if errorlevel 1 goto no_node

if not exist "%~dp0node_modules\." goto install
goto start_server

:install
echo Installing project dependencies...
call npm.cmd install
if errorlevel 1 goto install_failed

:start_server
echo Starting NSHXMB...
echo URL: http://127.0.0.1:5173/
echo Keep this window open while using the tool.
echo Close this window to stop NSHXMB.
echo.

start "" powershell.exe -NoProfile -WindowStyle Hidden -Command "$url='http://127.0.0.1:5173/'; for($i=0; $i -lt 120; $i++){ try { $response=Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 1; if($response.StatusCode -ge 200){ Start-Process $url; exit 0 } } catch {}; Start-Sleep -Milliseconds 500 }"
call npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
goto stopped

:no_node
echo ERROR: Node.js and npm were not found.
echo Install Node.js, then run this file again.
pause
exit /b 1

:install_failed
echo ERROR: Failed to install project dependencies.
pause
exit /b 1

:stopped
echo.
echo NSHXMB server stopped.
pause
endlocal
