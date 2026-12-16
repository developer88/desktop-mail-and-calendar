#!/usr/bin/env bash
set -euo pipefail

# Ensure WSL node & npm toolchains are available
if [ -d "/home/andrey/.local/bin" ]; then
  export PATH="/home/andrey/.local/bin:$PATH"
fi
if [ -d "/home/andrey/.nvm/versions/node/v22.22.0/bin" ]; then
  export PATH="/home/andrey/.nvm/versions/node/v22.22.0/bin:$PATH"
fi

echo "============================================================"
echo " Starting Local CI for Desktop Mail & Desktop Calendar"
echo "============================================================"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

if [[ "$REPO_ROOT" == /mnt/* ]]; then
  CACHE_ROOT="${XDG_CACHE_HOME:-$HOME/.cache}/desktop-google-apps"
  if [ -d "$REPO_ROOT/node_modules" ] && [ -f "$REPO_ROOT/package-lock.json" ]; then
    NM_CACHE="$CACHE_ROOT/node_modules"
    NM_STAMP="$CACHE_ROOT/package-lock.json.stamp"
    if [ ! -d "$NM_CACHE" ] || [ ! -f "$NM_STAMP" ] || ! cmp -s "$REPO_ROOT/package-lock.json" "$NM_STAMP"; then
      echo "-> Syncing node_modules to WSL ext4 cache for fast test execution..."
      mkdir -p "$CACHE_ROOT"
      rm -rf "$NM_CACHE.tmp"
      cp -a "$REPO_ROOT/node_modules" "$NM_CACHE.tmp"
      rm -rf "$NM_CACHE"
      mv "$NM_CACHE.tmp" "$NM_CACHE"
      cp "$REPO_ROOT/package-lock.json" "$NM_STAMP"
    fi
    export DESKTOP_NODE_MODULES_CACHE="$NM_CACHE"
  fi
fi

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
