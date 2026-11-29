$ErrorActionPreference = 'Stop'

if ($env:OS -ne 'Windows_NT') { throw 'This installer supports Windows only.' }
$node = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $node) { throw 'Node.js was not found. Install Node.js 20 or newer, then reopen your terminal.' }
$nodeVersion = & $node.Source --version
if ($nodeVersion -notmatch '^v(\d+)' -or [int]$Matches[1] -lt 20) { throw "Node.js 20 or newer is required. Found: $nodeVersion" }
if (-not (Get-Command claude.exe -ErrorAction SilentlyContinue)) { throw 'Claude Code was not found. Install Claude Code, then reopen your terminal.' }
$gatewayDir = Join-Path $PSScriptRoot 'gateway'
if (-not (Test-Path -LiteralPath (Join-Path $gatewayDir 'claudegpt.cmd'))) { throw 'Gateway files are missing. Keep the full repository together.' }
$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
$paths = @($userPath -split ';' | Where-Object { $_ })
if (-not ($paths | Where-Object { $_.TrimEnd('\') -ieq $gatewayDir.TrimEnd('\') })) {
    [Environment]::SetEnvironmentVariable('Path', ((@($paths) + $gatewayDir) -join ';'), 'User')
    Write-Host "Added to user PATH: $gatewayDir"
} else { Write-Host 'Gateway is already in your user PATH.' }
Write-Host 'Installation complete. Open a NEW terminal in your project and run: claudegpt'
Write-Host 'Keep this folder in place: the command uses the files in this directory.'
