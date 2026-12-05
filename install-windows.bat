@echo off
setlocal
cd /d "%~dp0"
title Conector ARCA - Instalacion
echo.
echo  Conector ARCA - Instalacion para Windows
echo  =========================================
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo  No se encontro Node.js.
  echo  Se abre la pagina de descarga: instala la version LTS y volve a ejecutar este archivo.
  start "" https://nodejs.org
  pause
  exit /b 1
)
for /f "tokens=1 delims=v." %%a in ('node -v') do set NODEMAJOR=%%a
if %NODEMAJOR% LSS 18 (
  echo  Tu version de Node.js es muy vieja. Instala la version LTS desde https://nodejs.org
  pause
  exit /b 1
)
echo  Instalando componentes...
call npm install --omit=dev --no-audit --no-fund
if errorlevel 1 (
  echo  No se pudieron instalar los componentes. Revisa la conexion a internet y volve a intentar.
  pause
  exit /b 1
)
echo  Creando accesos directos...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
 "$d=(Get-Location).Path; $w=New-Object -ComObject WScript.Shell;" ^
 "$places=@([Environment]::GetFolderPath('Desktop'), (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'));" ^
 "foreach($p in $places){" ^
 " $old=Join-Path $p 'Demo Fiscal ARCA.lnk'; if(Test-Path $old){ Remove-Item $old -Force };" ^
 " $s=$w.CreateShortcut((Join-Path $p 'Conector ARCA.lnk'));" ^
 " $s.TargetPath=Join-Path $env:WINDIR 'System32\wscript.exe';" ^
 " $s.Arguments='\"'+(Join-Path $d 'launcher.vbs')+'\"';" ^
 " $s.WorkingDirectory=$d; $s.IconLocation=(Join-Path $d 'assets\conector-arca.ico'); $s.Description='Conector ARCA'; $s.Save() }"
echo.
echo  Listo. Quedo el icono "Conector ARCA" en el escritorio y en el menu Inicio.
echo  Abriendo la app...
start "" wscript.exe "%~dp0launcher.vbs"
timeout /t 4 >nul
