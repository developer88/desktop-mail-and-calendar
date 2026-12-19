#!/usr/bin/env bash
set -euo pipefail

echo "============================================================"
echo " Starting Local CI for Desktop Mail & Desktop Calendar"
echo "============================================================"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

# Step 1: Security & Dependency Audit
echo ""
echo "-> [1/4] Auditing Node.js dependencies (npm audit)..."
npm audit

# Step 2: Build WinUI 3 Release & Debug Preview Apps & NSIS Installers into dist/ and dist-debug/
echo ""
echo "-> [2/4] Building WinUI 3 Release & Debug Preview apps and High-DPI NSIS installers..."
npm run dist:winui
npm run dist:winui:debug

# Step 3: Run WinUI 3 Unit & Visual Baseline Tests
echo ""
echo "-> [3/4] Running WinUI 3 .NET unit and visual baseline tests..."
npm run build
npm run test:dotnet

# Step 4: Run UI & E2E Node Verification Suites
echo ""
echo "-> [4/4] Running UI guardrail, observer, and E2E binary/installer suites..."
npm run test:ui
npm run test:e2e

echo ""
echo "============================================================"
echo " Local CI Passed Successfully!"
echo "============================================================"
