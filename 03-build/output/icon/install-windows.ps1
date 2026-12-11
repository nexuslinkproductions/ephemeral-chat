# Ephemeral Chat for Windows. Downloads the pinned V2 file and the red knot icon into %LOCALAPPDATA%\EphemeralChat,
# checks the file against the pinned sha256, adds "Ephemeral Chat" to the Start menu and the desktop, and opens it.
# It runs in its own Chrome or Edge profile with extensions off (an extension can read the page).
# Run in PowerShell:
#   irm https://raw.githubusercontent.com/nexuslinkproductions/ephemeral-chat/main/03-build/output/icon/install-windows.ps1 | iex
$ErrorActionPreference = 'Stop'
$base = 'https://raw.githubusercontent.com/nexuslinkproductions/ephemeral-chat/main/03-build/output'
$pin = '2092E0E9E8E3418BA167E22B99623094E0F5D05EA876014874BE1E3C4B53B87B'  # change together with ephemeral-chat-v2.html
$dir = Join-Path $env:LOCALAPPDATA 'EphemeralChat'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$html = Join-Path $dir 'ephemeral-chat-v2.html'
$ico = Join-Path $dir 'ephemeral-chat.ico'
Invoke-WebRequest "$base/ephemeral-chat-v2.html" -OutFile $html -UseBasicParsing
Invoke-WebRequest "$base/icon/ephemeral-chat.ico" -OutFile $ico -UseBasicParsing
$hash = (Get-FileHash $html -Algorithm SHA256).Hash
if ($hash -ne $pin) { Remove-Item $html; throw "The download does not match the pinned build ($hash). Nothing was installed." }
$browser = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $browser) { throw 'Neither Chrome nor Edge was found.' }
$url = ([System.Uri]$html).AbsoluteUri
$flags = "--user-data-dir=`"$dir\profile`" --no-first-run --disable-extensions --app=`"$url`""
$shell = New-Object -ComObject WScript.Shell
foreach ($folder in @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop'))) {
  $lnk = $shell.CreateShortcut((Join-Path $folder 'Ephemeral Chat.lnk'))
  $lnk.TargetPath = $browser
  $lnk.Arguments = $flags
  $lnk.IconLocation = "$ico,0"
  $lnk.WorkingDirectory = $dir
  $lnk.Description = 'Ephemeral Chat V2'
  $lnk.Save()
}
Start-Process $browser -ArgumentList $flags
Write-Host "Installed: Ephemeral Chat is on the desktop and in the Start menu. File $html, sha256 $hash"
