@echo off
setlocal
nu "%~dp0install.nu" --only pi --no-install %*
if errorlevel 1 (
  echo Pi profile could not be applied.
  pause
  exit /b 1
)
echo Pi profile setup complete. Restart Pi to load configured packages.
pause
