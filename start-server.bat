@echo off
REM RYD - Lokalen Webserver starten (Windows)
REM Bevorzugt Node (server.js), faellt sonst auf Python (server.py) zurueck.
REM %~dp0 = Verzeichnis dieser Batch-Datei (inkl. abschliessendem Backslash).

setlocal

REM In das Skriptverzeichnis wechseln, damit relative Pfade stimmen.
cd /d "%~dp0"

REM Pruefen, ob Node verfuegbar ist.
where node >nul 2>nul
if %ERRORLEVEL%==0 (
    echo Starte RYD-Server mit Node ...
    node "%~dp0server.js"
    goto :ende
)

REM Sonst pruefen, ob Python verfuegbar ist.
where python >nul 2>nul
if %ERRORLEVEL%==0 (
    echo Starte RYD-Server mit Python ...
    python "%~dp0server.py"
    goto :ende
)

REM Weder Node noch Python gefunden: hilfreiche Fehlermeldung.
echo.
echo FEHLER: Es wurde weder Node.js noch Python gefunden.
echo.
echo Bitte installieren Sie eines der folgenden Programme:
echo   - Node.js: https://nodejs.org/
echo   - Python 3: https://www.python.org/downloads/
echo.
echo Stellen Sie sicher, dass "node" bzw. "python" im PATH verfuegbar ist.
echo.
pause

:ende
endlocal
