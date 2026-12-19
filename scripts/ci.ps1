<#
.SYNOPSIS
  Native Windows CI runner for Desktop Mail & Desktop Calendar (no WSL required).
#>
$ErrorActionPreference = "Stop"

function Invoke-Step {
    param(
        [Parameter(Mandatory = $true)][string]$Label,
        [Parameter(Mandatory = $true)][scriptblock]$Action
    )
    Write-Host ""
    Write-Host $Label -ForegroundColor Yellow
    & $Action
    if ($LASTEXITCODE -ne 0) {
        Write-Error "CI step failed ($Label) with exit code $LASTEXITCODE"
        exit $LASTEXITCODE
    }
}

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host " Starting Local CI for Desktop Mail & Desktop Calendar" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan

$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

# Verify required native Windows toolchains
foreach ($tool in @("dotnet", "node", "npm")) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        Write-Error "Required tool '$tool' not found in PATH."
        exit 1
    }
}

# Step 1: Security & Dependency Audit
Invoke-Step "-> [1/4] Auditing Node.js dependencies (npm audit)..." { npm audit }

# Step 2: Build WinUI 3 Release & Debug Preview Apps & NSIS Installers into dist/ and dist-debug/
Invoke-Step "-> [2/4] Building WinUI 3 Release & Debug Preview apps and High-DPI NSIS installers..." {
    npm run dist:winui
    if ($LASTEXITCODE -ne 0) { return }
    npm run dist:winui:debug
}

# Step 3: Run WinUI 3 Unit & Visual Baseline Tests
Invoke-Step "-> [3/4] Running WinUI 3 .NET unit and visual baseline tests..." {
    npm run build
    if ($LASTEXITCODE -ne 0) { return }
    npm run test:dotnet
}

# Step 4: Run UI & E2E Node Verification Suites
Invoke-Step "-> [4/4] Running UI guardrail, observer, and E2E binary/installer suites..." {
    npm run test:ui
    if ($LASTEXITCODE -ne 0) { return }
    npm run test:e2e
}

Write-Host ""
Write-Host "============================================================" -ForegroundColor Green
Write-Host " Local CI Passed Successfully!" -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Green
