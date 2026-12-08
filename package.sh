#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PARENT_DIR="$(dirname "$SCRIPT_DIR")"
BASE_NAME="$(basename "$SCRIPT_DIR")"

if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
  C_RESET='\033[0m'
  C_BOLD='\033[1m'
  C_RED='\033[31m'
  C_GREEN='\033[32m'
  C_YELLOW='\033[33m'
  C_CYAN='\033[36m'
else
  C_RESET=''
  C_BOLD=''
  C_RED=''
  C_GREEN=''
  C_YELLOW=''
  C_CYAN=''
fi

info() { printf "${C_CYAN}[INFO]${C_RESET} %s\n" "$*"; }
ok()   { printf "${C_GREEN}[ OK ]${C_RESET} %s\n" "$*"; }
err()  { printf "${C_RED}[ERR ]${C_RESET} %s\n" "$*" >&2; }

# 1. Verify pre-built frontend exists
FRONTEND_ENTRY="$SCRIPT_DIR/frontend/dist/index.html"
if [ ! -f "$FRONTEND_ENTRY" ]; then
  err "Pre-built frontend not found: $FRONTEND_ENTRY"
  printf "  Please build the frontend before packaging:\n" >&2
  printf "    cd \"%s/frontend\" && npm install && npm run build\n" "$SCRIPT_DIR" >&2
  exit 1
fi
ok "Verified pre-built frontend ($FRONTEND_ENTRY)."

# 2. Ensure core scripts are executable
for script in "$SCRIPT_DIR/start.sh" "$SCRIPT_DIR/stop.sh" "$SCRIPT_DIR/package.sh"; do
  if [ -f "$script" ]; then
    chmod +x "$script"
  fi
done

# 3. Prepare output paths
DATE_STAMP="$(date +%Y%m%d)"
DIST_DIR="$SCRIPT_DIR/dist"
ARCHIVE_NAME="astraledge-range-studio-${DATE_STAMP}.tar.gz"
ARCHIVE_PATH="$DIST_DIR/$ARCHIVE_NAME"
SHA_PATH="${ARCHIVE_PATH}.sha256"

mkdir -p "$DIST_DIR"

info "Creating release archive: $ARCHIVE_PATH"

# Avoid macOS AppleDouble (._*) files if packaged on macOS
export COPYFILE_DISABLE=1

tar -czf "$ARCHIVE_PATH" \
  -C "$PARENT_DIR" \
  --exclude="$BASE_NAME/.venv" \
  --exclude="$BASE_NAME/data" \
  --exclude="$BASE_NAME/dist" \
  --exclude="$BASE_NAME/.git" \
  --exclude="$BASE_NAME/frontend/node_modules" \
  --exclude="$BASE_NAME/frontend/.vite" \
  --exclude="__pycache__" \
  --exclude="*.pyc" \
  --exclude="*.pyo" \
  --exclude=".DS_Store" \
  --exclude=".pytest_cache" \
  --exclude=".mypy_cache" \
  --exclude=".ruff_cache" \
  --exclude=".vscode" \
  --exclude=".idea" \
  "$BASE_NAME"

# 4. Generate SHA-256 checksum
(
  cd "$DIST_DIR"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$ARCHIVE_NAME" > "${ARCHIVE_NAME}.sha256"
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$ARCHIVE_NAME" > "${ARCHIVE_NAME}.sha256"
  else
    err "Neither sha256sum nor shasum found to generate checksum."
    exit 1
  fi
)

ARCHIVE_SIZE="$(du -h "$ARCHIVE_PATH" | awk '{print $1}')"
SHA_DIGEST="$(awk '{print $1}' "$SHA_PATH")"

printf "\n"
ok "Release package created successfully!"
printf "  ${C_BOLD}Archive:${C_RESET}   %s (%s)\n" "$ARCHIVE_PATH" "$ARCHIVE_SIZE"
printf "  ${C_BOLD}Checksum:${C_RESET}  %s\n" "$SHA_PATH"
printf "  ${C_BOLD}SHA-256:${C_RESET}   %s\n" "$SHA_DIGEST"
printf "  ${C_BOLD}Verify:${C_RESET}    cd %s && sha256sum -c %s.sha256\n\n" "$DIST_DIR" "$ARCHIVE_NAME"
