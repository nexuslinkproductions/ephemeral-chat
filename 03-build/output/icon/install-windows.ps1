# Ephemeral Chat for Windows. Installs the auto-sync launcher and the red knot icon into %LOCALAPPDATA%\EphemeralChat,
# adds "Ephemeral Chat" to the Start menu and the desktop, and opens it. Each start fetches the current build from
# main and checks its sha256; offline it opens the copy on disk. Rerun this to get a newer launcher.
# It runs in its own Chrome or Edge profile with extensions off (an extension can read the page).
# Run in PowerShell:
#   irm https://raw.githubusercontent.com/nexuslinkproductions/ephemeral-chat/main/03-build/output/icon/install-windows.ps1 | iex
$ErrorActionPreference = 'Stop'
$base = 'https://raw.githubusercontent.com/nexuslinkproductions/ephemeral-chat/main'
$dir = Join-Path $env:LOCALAPPDATA 'EphemeralChat'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$launcher = Join-Path $dir 'launch-and-update.ps1'
$ico = Join-Path $dir 'ephemeral-chat.ico'
Invoke-WebRequest "$base/scripts/launch-and-update.ps1" -OutFile $launcher -UseBasicParsing
Invoke-WebRequest "$base/03-build/output/icon/ephemeral-chat.ico" -OutFile $ico -UseBasicParsing
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$flags = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$launcher`""
$shell = New-Object -ComObject WScript.Shell
foreach ($folder in @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop'))) {
  $lnk = $shell.CreateShortcut((Join-Path $folder 'Ephemeral Chat.lnk'))
  $lnk.TargetPath = $powershell
  $lnk.Arguments = $flags
  $lnk.IconLocation = "$ico,0"
  $lnk.WorkingDirectory = $dir
  $lnk.Description = 'Ephemeral Chat'
  $lnk.Save()
}
Start-Process $powershell -ArgumentList $flags -Wait
if (-not (Test-Path (Join-Path $dir 'ephemeral-chat-v3.html'))) { throw 'The app could not be downloaded or failed its sha256 check. Nothing to open yet.' }
Write-Host "Installed: Ephemeral Chat is on the desktop and in the Start menu."
