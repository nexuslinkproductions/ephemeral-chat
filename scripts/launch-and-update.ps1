# Windows launcher (PowerShell 5.1 and PowerShell 7+):
# Syncs the single-file app with main, verifies its sha256, and opens it cleanly.
# Offline, slow, or unreachable GitHub: opens the verified copy already on disk.
# Flags:
#   -CreateShortcut : creates an "Ephemeral Chat.lnk" shortcut on the Desktop
#   -Offline        : skips the update check (same as $env:EPHEMERAL_OFFLINE=1)
#   -NoLaunch       : syncs only without opening a browser (same as $env:EPHEMERAL_NO_LAUNCH=1)
# It only ever replaces the HTML file, never itself. Rerun install-windows.ps1 to get a newer launcher.
[CmdletBinding()]
param(
  [switch]$CreateShortcut,
  [switch]$Offline,
  [switch]$NoLaunch
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'  # keeps Windows PowerShell 5.1 downloads fast

$repo = 'nexuslinkproductions/ephemeral-chat'
$api = if ($env:EPHEMERAL_API) { $env:EPHEMERAL_API } else { "https://api.github.com/repos/$repo/commits/main" }
$raw = if ($env:EPHEMERAL_RAW) { $env:EPHEMERAL_RAW } else { "https://raw.githubusercontent.com/$repo" }
$dir = Join-Path $env:LOCALAPPDATA 'EphemeralChat'
$html = Join-Path $dir 'ephemeral-chat-v3.html'
New-Item -ItemType Directory -Force -Path $dir | Out-Null

function New-DesktopShortcut {
  param(
    [Parameter(Mandatory = $true)][string]$ScriptPath,
    [Parameter(Mandatory = $true)][string]$WorkDir
  )
  $desktop = [Environment]::GetFolderPath('Desktop')
  if (-not $desktop -or -not (Test-Path $desktop)) {
    throw 'Could not locate the Windows Desktop directory.'
  }
  $shell = New-Object -ComObject WScript.Shell
  $lnkPath = Join-Path $desktop 'Ephemeral Chat.lnk'
  $lnk = $shell.CreateShortcut($lnkPath)

  if ($PSVersionTable.PSVersion.Major -ge 7 -and (Get-Command pwsh -ErrorAction SilentlyContinue)) {
    $lnk.TargetPath = (Get-Command pwsh).Source
  } else {
    $lnk.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  }
  $lnk.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$ScriptPath`""
  $lnk.WorkingDirectory = $WorkDir
  $lnk.Description = 'Ephemeral Chat (Zero-Disk WebRTC Messenger)'
  $ico = Join-Path $WorkDir 'ephemeral-chat.ico'
  if (Test-Path $ico) {
    $lnk.IconLocation = "$ico,0"
  }
  $lnk.Save()
  Write-Host "Desktop shortcut created: $lnkPath"
}

if ($CreateShortcut) {
  $selfPath = if ($PSCommandPath) { $PSCommandPath } else { Join-Path $dir 'launch-and-update.ps1' }
  New-DesktopShortcut -ScriptPath $selfPath -WorkDir $dir
}

$skipNetwork = $Offline.IsPresent -or [bool]$env:EPHEMERAL_OFFLINE
if (-not $skipNetwork) {
  $tmp = Join-Path $dir ".download.$PID"
  try {
    if ($PSVersionTable.PSVersion.Major -lt 6) {
      [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    }
    $headers = @{ Accept = 'application/vnd.github.sha' }
    $head = "$(Invoke-RestMethod -Uri $api -Headers $headers -UserAgent 'ephemeral-chat-launcher' -TimeoutSec 2)".Trim()
    if ($head -cnotmatch '^[0-9a-f]{40}$') { throw 'unexpected answer from GitHub' }

    $base = "$raw/$head/03-build/output"
    $manifest = Invoke-RestMethod -Uri "$base/latest.json" -UserAgent 'ephemeral-chat-launcher' -TimeoutSec 2
    if ($manifest -is [string]) { $manifest = $manifest | ConvertFrom-Json }
    $want = "$($manifest.sha256)".Trim().ToLowerInvariant()
    if ($want -cnotmatch '^[0-9a-f]{64}$') { throw 'release manifest is damaged' }

    $have = if (Test-Path $html) { (Get-FileHash -Path $html -Algorithm SHA256).Hash.ToLowerInvariant() } else { '' }
    if ($have -ne $want) {
      $reqParams = @{
        Uri        = "$base/ephemeral-chat-v3.html"
        OutFile    = $tmp
        UserAgent  = 'ephemeral-chat-launcher'
        TimeoutSec = 20
      }
      if ($PSVersionTable.PSVersion.Major -lt 6) {
        $reqParams['UseBasicParsing'] = $true
      }
      Invoke-WebRequest @reqParams
      $got = (Get-FileHash -Path $tmp -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($got -ne $want) { throw 'downloaded file failed the sha256 check' }
      # File.Replace swaps in one step. NullString means no backup file.
      if (Test-Path $html) {
        [IO.File]::Replace($tmp, $html, [NullString]::Value)
      } else {
        [IO.File]::Move($tmp, $html)
      }
      Write-Host "Updated Ephemeral Chat (sha256 $want)."
    }
  } catch {
    Write-Warning "Update check did not complete ($($_.Exception.Message)). Using the copy on disk."
  } finally {
    if (Test-Path $tmp) { Remove-Item $tmp -Force }
  }
}

if (-not (Test-Path $html)) {
  throw 'No app on disk yet. Connect to the internet and run this again.'
}
if ($NoLaunch.IsPresent -or [bool]$env:EPHEMERAL_NO_LAUNCH) {
  return
}

$url = ([System.Uri]$html).AbsoluteUri
$candidates = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
  "$env:ProgramFiles\BraveSoftware\Brave-Browser\Application\brave.exe",
  "${env:ProgramFiles(x86)}\BraveSoftware\Brave-Browser\Application\brave.exe",
  "$env:LOCALAPPDATA\BraveSoftware\Brave-Browser\Application\brave.exe",
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
)
$browser = $candidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1

if ($browser) {
  # Own profile with extensions off: an extension can read the page.
  $profileDir = Join-Path $dir 'profile'
  Write-Host "Launching Ephemeral Chat with isolated browser profile: $browser"
  Start-Process -FilePath $browser -ArgumentList "--user-data-dir=`"$profileDir`" --no-first-run --disable-extensions --app=`"$url`""
} else {
  Write-Warning 'No Chrome, Brave, or Edge installation found. Opening in your default browser.'
  Start-Process -FilePath $url
}
