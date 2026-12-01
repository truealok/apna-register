@echo off
title Apna Register - Billing & Stock Management

:: Always run from the folder that contains this file
set "PROJECT=%~dp0"
cd /d "%PROJECT%"

echo.
echo   ============================================
echo     APNA REGISTER
echo     Billing ^& Stock Management
echo   ============================================
echo.
echo   Starting the application...
echo   Do NOT close this window while the app runs.
echo.

call npm run dev

echo.
echo   Apna Register has been closed. You can close this window.
pause
