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

# Step 1: Format Check
echo ""
echo "-> [1/8] Checking Rust code formatting (cargo fmt)..."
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
echo "-> [2/8] Running Rust linter (cargo clippy)..."
cargo clippy --package desktop-apps-core --all-targets -- -D warnings
cargo clippy --target x86_64-pc-windows-msvc --workspace --all-targets -- -D warnings

# Step 3: Security & Dependency Audits
echo ""
echo "-> [3/8] Auditing Rust and Node.js dependencies (cargo audit & npm audit)..."
cargo audit --version >/dev/null 2>&1 || {
  echo "cargo-audit is required but not available in PATH. Install with 'cargo install cargo-audit --locked'." >&2
  exit 1
}
cargo audit
npm audit

# Step 4: Run Rust Unit & Integration Tests
echo ""
echo "-> [4/8] Running unit and integration tests across workspace..."
cargo test --package desktop-apps-core -- --nocapture

# Step 5: Run UI, Asset, Security, & Visual Regression Test Suites
echo ""
echo "-> [5/8] Verifying UI, icons up to 1024x1024, Trusted Types CSP, and screenshots..."
npm run test:ui

# Step 6: Build Windows WebView2 Release Binaries
echo ""
echo "-> [6/8] Building Windows release binaries for Mail and Calendar apps..."
npm run build

# Step 7: Build Installers and Prepare Release Artifacts
echo ""
echo "-> [7/8] Building High-DPI installers, staging artifacts, and calculating checksums..."
node scripts/build-installers.js
node scripts/prepare-release.js

# Step 8: Run End-to-End (E2E) Bundle & Binary Tests
echo ""
echo "-> [8/8] Running End-to-End (E2E) bundle simulation and PE binary verification tests..."
npm run test:e2e

echo ""
echo "============================================================"
echo " Local CI Passed Successfully!"
echo "============================================================"
