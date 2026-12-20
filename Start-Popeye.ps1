$env:HUMANOIT_HOME = "D:\HumanoitData"
$env:TEMP = "D:\HumanoitData\Temp"
$env:TMP = "D:\HumanoitData\Temp"
$env:UV_CACHE_DIR = "D:\HumanoitData\Caches\uv"
$env:UV_PYTHON_INSTALL_DIR = "D:\HumanoitData\Runtimes\python"

# Windows PowerShell 5.1. Uses the project's verified Companion installer.
$ErrorActionPreference = 'Stop'
$root = 'D:\humanoit-main'
$origin = 'http://localhost:5850'
Set-Location -LiteralPath $root
$logs = Join-Path $root ('launcher-logs\' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
$null = New-Item -ItemType Directory -Path $logs -Force
$editor = $null
$companion = $null
$lastProbe = ''
function Test-Editor {
    try {
        $local = Get-Content -LiteralPath (Join-Path $root 'output\web\companion\manifest.json') -Raw | ConvertFrom-Json
        $remote = Invoke-RestMethod -Uri "$origin/companion/manifest.json" -TimeoutSec 3
        return ($remote.protocol -eq 1 -and $local.downloads[0].sha256 -eq $remote.downloads[0].sha256)
    } catch { return $false }
}
function Test-Companion {
    try {
        $response = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5868/v1/status' -Headers @{Origin=$origin} -TimeoutSec 3
        $data = $response.Content | ConvertFrom-Json
        $cors = [string]$response.Headers['Access-Control-Allow-Origin']
        $script:lastProbe = "HTTP $($response.StatusCode); service=$($data.service); protocol=$($data.protocol); CORS=$cors"
        return ($data.service -eq 'humanoit-companion' -and $data.protocol -eq 1 -and $cors -eq $origin)
    } catch { $script:lastProbe = $_.Exception.Message; return $false }
}
function Show-Logs {
    Write-Host "Logs: $logs" -ForegroundColor Yellow
    Get-ChildItem -LiteralPath $logs -Filter '*.log' | ForEach-Object {
        Write-Host "--- $($_.Name) ---"
        Get-Content -LiteralPath $_.FullName -Tail 25
    }
    if ($script:lastProbe) { Write-Host "Companion probe: $script:lastProbe" }
}
try {
    if (-not (Test-Path -LiteralPath 'package.json')) { throw 'Project package.json missing.' }
    Write-Host 'Popeye Studio | port 5850' -ForegroundColor Cyan
    if (-not (Test-Editor)) {
        $editor = Start-Process -FilePath $env:ComSpec -ArgumentList '/d /c npm.cmd run dev -- --port 5850' -WorkingDirectory $root -NoNewWindow -PassThru -RedirectStandardOutput (Join-Path $logs 'editor.log') -RedirectStandardError (Join-Path $logs 'editor-error.log')
        Write-Host 'Starting editor...'
        $deadline = (Get-Date).AddMinutes(5)
        while (-not (Test-Editor)) {
            if ($editor.HasExited) { throw "Editor process exited: $($editor.ExitCode)" }
            if ((Get-Date) -gt $deadline) { throw 'Editor readiness check timed out.' }
            Start-Sleep -Seconds 2
        }
    }
    Write-Host 'Editor is responding.' -ForegroundColor Green
    if (-not (Test-Companion)) {
        Write-Host "Companion not ready: $lastProbe" -ForegroundColor Yellow
        # Use the local, trusted command generator, not text supplied by a server.
        $js = @"
import { readFileSync } from 'node:fs';
import { companionCommand } from './src/platform/web/install-command.js';
const m = JSON.parse(readFileSync('./output/web/companion/manifest.json','utf8'));
console.log(companionCommand(m, 'http://localhost:5850', 'windows').command);
"@
        $command = $js | & node.exe --input-type=module -
        if ($LASTEXITCODE -ne 0 -or @($command).Count -ne 1 -or -not $command) { throw 'Failed to generate verified Companion command.' }
        $runner = Join-Path $logs 'companion-start.ps1'
        Set-Content -LiteralPath $runner -Value $command -Encoding UTF8
        $argsLine = '-NoProfile -ExecutionPolicy Bypass -File "' + $runner + '"'
        $companion = Start-Process -FilePath 'powershell.exe' -ArgumentList $argsLine -WorkingDirectory $root -NoNewWindow -PassThru -RedirectStandardOutput (Join-Path $logs 'companion.log') -RedirectStandardError (Join-Path $logs 'companion-error.log')
        Write-Host 'Starting Companion...'
        $deadline = (Get-Date).AddMinutes(5)
        while (-not (Test-Companion)) {
            if ($companion.HasExited) { throw "Companion installer exited: $($companion.ExitCode)" }
            if ((Get-Date) -gt $deadline) { throw 'Companion readiness check timed out.' }
            Start-Sleep -Seconds 2
        }
    }
    Write-Host "Companion is responding: $lastProbe" -ForegroundColor Green
    Write-Host 'Open the editor once. Approve connection if prompted.' -ForegroundColor Green
    Start-Process "$origin/editor"
    Write-Host "Keep this console open. Logs: $logs"
    while ($true) {
        Start-Sleep -Seconds 5
        if (-not (Test-Companion)) { throw "Companion stopped responding: $lastProbe" }
        if (-not (Test-Editor)) { throw 'Editor stopped responding.' }
    }
} catch {
    Write-Host "STARTUP ERROR: $($_.Exception.Message)" -ForegroundColor Red
    Show-Logs
    exit 1
}

