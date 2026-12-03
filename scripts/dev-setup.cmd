@echo off
rem Double-click or run from cmd.exe. Delegates to scripts/dev-setup.sh in Git Bash.
setlocal
cd /d "%~dp0.."

set "BASH=%ProgramFiles%\Git\bin\bash.exe"
if not exist "%BASH%" set "BASH=%ProgramFiles(x86)%\Git\bin\bash.exe"
if not exist "%BASH%" set "BASH=%LocalAppData%\Programs\Git\bin\bash.exe"

if not exist "%BASH%" (
  echo Git Bash not found.
  echo Install Git for Windows, or run scripts\dev-setup.sh from a bash shell.
  exit /b 1
)

"%BASH%" "scripts/dev-setup.sh" %*
