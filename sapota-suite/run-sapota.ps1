param(
    [switch]$NoTunnel,
    [int]$TunnelPort = 5173
)

$ErrorActionPreference = "Stop"
$SuiteRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$ApiDir = Join-Path $SuiteRoot "backend\Sapota.Api"
$MemberDir = Join-Path $SuiteRoot "sapota-member-app"
$BackofficeDir = Join-Path $SuiteRoot "sapota-backoffice-app"

foreach ($dir in @($ApiDir, $MemberDir, $BackofficeDir)) {
    if (-not (Test-Path $dir)) {
        Write-Error "Missing expected directory: $dir"
    }
}

Write-Host "Starting Sapota Suite for Apogee Club..." -ForegroundColor Cyan

Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location '$ApiDir'; `$Host.UI.RawUI.WindowTitle = 'Sapota.Api (7001)'; dotnet run"
) | Out-Null

Start-Sleep -Seconds 2

Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location '$MemberDir'; `$Host.UI.RawUI.WindowTitle = 'Sapota Member App (5173)'; npm run dev"
) | Out-Null

Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location '$BackofficeDir'; `$Host.UI.RawUI.WindowTitle = 'Sapota Backoffice ERP (5174)'; npm run dev"
) | Out-Null

$cfCmd = Get-Command cloudflared -ErrorAction SilentlyContinue
if (-not $NoTunnel) {
    if ($cfCmd) {
        Start-Sleep -Seconds 2
        Start-Process powershell -ArgumentList @(
            "-NoExit",
            "-Command",
            "`$Host.UI.RawUI.WindowTitle = 'Cloudflare Tunnel (:$TunnelPort)'; cloudflared tunnel --url http://localhost:$TunnelPort"
        ) | Out-Null
    }
    else {
        Write-Warning "cloudflared was not found in PATH. Skipping HTTPS tunnel (use -NoTunnel to silence this)."
    }
}

Write-Host ""
Write-Host "Sapota services launched:" -ForegroundColor Green
Write-Host "  - Sapota.Api:          http://localhost:7001"
Write-Host "  - Member App (GPS):    http://localhost:5173/?mobile=1"
Write-Host "  - Backoffice ERP:      http://localhost:5174"
if (-not $NoTunnel -and $cfCmd) {
    Write-Host "  - Cloudflare Tunnel:   Check the tunnel window for your https://*.trycloudflare.com URL" -ForegroundColor Yellow
}