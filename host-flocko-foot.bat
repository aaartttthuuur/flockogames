@echo off
chcp 65001 >nul
title Ragdoll Flocko - Hôte local
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js est requis. Installe la version LTS depuis https://nodejs.org puis relance.
  pause
  exit /b 1
)
if not exist node_modules\express (
  echo Installation des dependances de FlockoGames...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo Echec de l'installation des dependances.
    pause
    exit /b 1
  )
)
if not exist node_modules\ws (
  echo Installation des dependances WebSocket...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo Echec de l'installation des dependances.
    pause
    exit /b 1
  )
)
call npm run host:ragdoll-flocko:local
pause
