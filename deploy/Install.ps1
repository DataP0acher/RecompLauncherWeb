# Run in the Steam user's interactive session.
[CmdletBinding()]
param(
 [Parameter(Mandatory)][ipaddress]$Listen,
 [Parameter(Mandatory)][ipaddress]$Proxy,
 [Parameter(Mandatory)][string]$Origin,
 [Parameter(Mandatory)][string]$Admin,
 [switch]$NoStartup,
 [switch]$ValidateOnly
)
$ErrorActionPreference='Stop'
function Test-PrivateAddress([ipaddress]$Address){
 $b=$Address.GetAddressBytes()
 return ($b.Length -eq 4 -and ($b[0] -eq 10 -or ($b[0] -eq 172 -and $b[1] -ge 16 -and $b[1] -le 31) -or ($b[0] -eq 192 -and $b[1] -eq 168)))
}
if (!(Test-PrivateAddress $Listen) -or !(Test-PrivateAddress $Proxy) -or $Listen.Equals($Proxy)){throw 'Supply separate private IPv4 addresses for host and proxy.'}
if ($Origin -cnotmatch '^https://[a-z0-9.-]+(:[0-9]+)?$' -or ([uri]$Origin).GetLeftPart([UriPartial]::Authority) -cne $Origin){throw 'Use the exact lowercase HTTPS origin without a trailing slash.'}
if ($Admin -notmatch '^[!-~]+$' -or $Admin.Contains(',')){throw 'Invalid Remote-User.'}
$config=@{listen=$Listen.ToString();proxy=$Proxy.ToString();origin=$Origin;admin=$Admin} | ConvertTo-Json
if ($ValidateOnly){return}
if (!(Get-NetIPAddress -IPAddress $Listen.ToString() -ErrorAction SilentlyContinue)){throw 'Listen address not assigned to this host.'}
if (Get-Process recomplauncher -ErrorAction SilentlyContinue){throw 'Exit RecompLauncher, including its tray icon, before installing.'}
$homeDir=Join-Path $env:LOCALAPPDATA RecompLauncherWeb
$exe=Join-Path $homeDir recomplauncher.exe
$source=Join-Path $PSScriptRoot recomplauncher.exe
if (!(Test-Path $source)){throw 'Extract the whole release ZIP first.'}
if (Test-Path $exe){
 $backup="$homeDir-backup-$(Get-Date -Format yyyyMMddHHmmss)"
 if(Test-Path $backup){throw 'Backup already exists.'}
 Copy-Item $homeDir $backup -Recurse
 Write-Host "Backup at $backup"
}
New-Item -ItemType Directory -Force -Path $homeDir | Out-Null
Copy-Item $source $homeDir -Force
Get-ChildItem -Path $PSScriptRoot -Filter '*.dll' | Copy-Item -Destination $homeDir -Force
[IO.File]::WriteAllText((Join-Path $homeDir companion.json),$config,[Text.UTF8Encoding]::new($false))
$link=Join-Path ([Environment]::GetFolderPath('Startup')) 'RecompLauncherWeb.lnk'
if (!$NoStartup){
 $shortcut=(New-Object -ComObject WScript.Shell).CreateShortcut($link)
 $shortcut.TargetPath=$exe
 $shortcut.WorkingDirectory=$homeDir
 $shortcut.Save()
}elseif(Test-Path $link){Remove-Item -LiteralPath $link}
Start-Process -FilePath $exe -WorkingDirectory $homeDir
Write-Host "Check $homeDir\companion-status.txt and select the game library in desktop Settings."
