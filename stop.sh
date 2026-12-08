#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

DATA_DIR="$SCRIPT_DIR/data"
PID_FILE="$DATA_DIR/studio.pid"
PORT_FILE="$DATA_DIR/studio.port"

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
warn() { printf "${C_YELLOW}[WARN]${C_RESET} %s\n" "$*"; }
err()  { printf "${C_RED}[ERR ]${C_RESET} %s\n" "$*" >&2; }

# 1. Gracefully stop studio server process
if [ ! -f "$PID_FILE" ]; then
  info "No PID file found at $PID_FILE. AstralEdge Range Studio does not appear to be running."
else
  PID="$(tr -d '[:space:]' < "$PID_FILE" 2>/dev/null || true)"
  if [ -z "$PID" ]; then
    warn "PID file is empty; cleaning up stale PID file."
    rm -f "$PID_FILE" "$PORT_FILE"
  elif ! kill -0 "$PID" 2>/dev/null; then
    warn "Process PID $PID is not running (stale PID file); cleaning up."
    rm -f "$PID_FILE" "$PORT_FILE"
  else
    info "Stopping AstralEdge Range Studio (PID: $PID)..."
    kill -TERM "$PID" 2>/dev/null || true

    STOPPED=false
    for _ in $(seq 1 20); do
      if ! kill -0 "$PID" 2>/dev/null; then
        STOPPED=true
        break
      fi
      sleep 0.5
    done

    if [ "$STOPPED" != true ]; then
      warn "Process PID $PID did not exit within 10s; sending SIGKILL..."
      kill -KILL "$PID" 2>/dev/null || true
      sleep 0.5
    fi

    rm -f "$PID_FILE" "$PORT_FILE"
    ok "AstralEdge Range Studio stopped."
  fi
fi

# 2. Check for residual interactive sandbox / range containers (read-only notice, never auto-delete)
if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  RESIDUAL_CONTAINERS="$(
    docker ps --format '{{.ID}} | {{.Names}} | {{.Image}} | {{.Status}} | project={{.Label "com.docker.compose.project"}}' 2>/dev/null \
      | grep -iE '(astraledge|harbor|range-studio|sandbox|cyberrange|pentest|attacker|victim|target)' || true
  )"

  if [ -n "$RESIDUAL_CONTAINERS" ]; then
    printf "\n"
    warn "Detected running container(s) that may belong to interactive sandboxes or ranges:"
    printf "${C_BOLD}%s${C_RESET}\n" "--------------------------------------------------------------------------------"
    printf "%s\n" "$RESIDUAL_CONTAINERS"
    printf "${C_BOLD}%s${C_RESET}\n" "--------------------------------------------------------------------------------"
    info "These containers were NOT removed automatically to protect your unrelated workloads."
    info "To stop a specific container:        docker rm -f <CONTAINER_ID>"
    info "To stop a compose range project:     docker compose -p <PROJECT_NAME> down"
    printf "\n"
  fi
fi
