#!/usr/bin/env bash
set -euo pipefail

# Ensure WSL node, npm, and cargo toolchains are available
if [ -d "/home/andrey/.local/bin" ]; then
  export PATH="/home/andrey/.local/bin:$PATH"
fi
if [ -d "/home/andrey/.nvm/versions/node/v22.22.0/bin" ]; then
  export PATH="/home/andrey/.nvm/versions/node/v22.22.0/bin:$PATH"
fi
if [ -d "/home/andrey/.cargo/bin" ]; then
  export PATH="/home/andrey/.cargo/bin:$PATH"
fi

echo "============================================================"
echo " Starting Local CI for Desktop Mail & Desktop Calendar"
echo "============================================================"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

# When running from WSL against a Windows /mnt/* checkout, keep Cargo target artifacts
# and a cached copy of node_modules on native Linux ext4 to avoid 9p filesystem overhead
# and Windows Defender real-time scanning during compilation.
if [[ "$REPO_ROOT" == /mnt/* ]]; then
  CACHE_ROOT="${XDG_CACHE_HOME:-$HOME/.cache}/desktop-google-apps"
  export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$CACHE_ROOT/target}"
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

# Step 1: Format Check
echo ""
echo "-> [1/7] Checking Rust code formatting (cargo fmt)..."
cargo fmt --version >/dev/null 2>&1 || {
  echo "cargo-fmt is required but not available in PATH." >&2
  exit 1
}
cargo fmt --all -- --check || {
  echo "Formatting issues detected. Run 'cargo fmt --all' to fix." >&2
  exit 1
}
echo "Formatting is clean."

# Step 2: Rust Linter (Clippy)
echo ""
echo "-> [2/7] Running Rust linter (cargo clippy)..."
cargo clippy --package desktop-apps-core --all-targets -- -D warnings
cargo clippy --target x86_64-pc-windows-msvc --workspace --all-targets --release -- -D warnings

# Step 3: Security & Dependency Audits
echo ""
echo "-> [3/7] Auditing Rust and Node.js dependencies (cargo audit & npm audit)..."
cargo audit --version >/dev/null 2>&1 || {
  echo "cargo-audit is required but not available in PATH. Install with 'cargo install cargo-audit --locked'." >&2
  exit 1
}
cargo audit
npm audit

# Step 4: Build Windows WebView2 Release Binaries Once
echo ""
echo "-> [4/7] Building Windows release binaries once for Mail and Calendar apps..."
npm run build

# Step 5: Run Rust Unit/Core Tests & UI Test Suites (reusing release build artifacts)
echo ""
echo "-> [5/7] Running Rust tests, UI checks, icons up to 1024x1024, Trusted Types CSP, and screenshots..."
cargo test --package desktop-apps-core -- --nocapture
cargo test --target x86_64-pc-windows-msvc --package desktop-apps-core --release --no-run
npm run test:ui

# Step 6: Build Installers and Stage Release Artifacts (reusing already-built apps)
echo ""
echo "-> [6/7] Building High-DPI installers, staging artifacts, and calculating checksums..."
npm run build:installers
npm run release:prepare

# Step 7: Run End-to-End (E2E) Bundle, Binary & Installer Tests
echo ""
echo "-> [7/7] Running End-to-End (E2E) bundle simulation and PE binary verification tests..."
npm run test:e2e

echo ""
echo "============================================================"
echo " Local CI Passed Successfully!"
echo "============================================================"
