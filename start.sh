#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# Defaults
HOST="0.0.0.0"
PORT="8765"
USE_CN=false
NO_BROWSER=false
FOREGROUND=false

TSINGHUA_PYPI="https://pypi.tuna.tsinghua.edu.cn/simple"
HF_MIRROR_URL="https://hf-mirror.com"

DATA_DIR="$SCRIPT_DIR/data"
PID_FILE="$DATA_DIR/studio.pid"
PORT_FILE="$DATA_DIR/studio.port"
LOG_FILE="$DATA_DIR/studio.log"
VENV_DIR="$SCRIPT_DIR/.venv"
REQ_FILE="$SCRIPT_DIR/requirements.txt"
DEPS_MARKER="$VENV_DIR/.deps_installed"

# Color helpers
if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
  C_RESET='\033[0m'
  C_BOLD='\033[1m'
  C_DIM='\033[2m'
  C_RED='\033[31m'
  C_GREEN='\033[32m'
  C_YELLOW='\033[33m'
  C_BLUE='\033[34m'
  C_CYAN='\033[36m'
else
  C_RESET=''
  C_BOLD=''
  C_DIM=''
  C_RED=''
  C_GREEN=''
  C_YELLOW=''
  C_BLUE=''
  C_CYAN=''
fi

info()    { printf "${C_CYAN}[INFO]${C_RESET} %s\n" "$*"; }
ok()      { printf "${C_GREEN}[ OK ]${C_RESET} %s\n" "$*"; }
warn()    { printf "${C_YELLOW}[WARN]${C_RESET} %s\n" "$*"; }
err()     { printf "${C_RED}[ERR ]${C_RESET} %s\n" "$*" >&2; }

usage() {
  cat <<'USAGE'
AstralEdge Range Studio - One-Click Launcher

Usage:
  ./start.sh [OPTIONS]

Options:
  --port <PORT>    Listen port (default: 8765; auto-increments if occupied)
  --host <HOST>    Bind host address (default: 0.0.0.0)
  --cn             Use China mirrors (PyPI Tsinghua + HF_ENDPOINT=https://hf-mirror.com)
  --no-browser     Do not automatically open the browser after startup
  --foreground     Run in foreground (for debugging; default runs in background)
  -h, --help       Show this help message and exit

Environment Variables:
  PYPI_INDEX       Custom PyPI index URL (overridden by --cn)
  HF_ENDPOINT      Custom HuggingFace endpoint (overridden by --cn)

Examples:
  ./start.sh
  ./start.sh --cn --port 9000
  ./start.sh --foreground --no-browser
USAGE
}

# Parse CLI arguments
while [ $# -gt 0 ]; do
  case "$1" in
    --port)
      [ $# -ge 2 ] || { err "Missing value for --port"; exit 1; }
      PORT="$2"
      shift 2
      ;;
    --port=*)
      PORT="${1#*=}"
      shift
      ;;
    --host)
      [ $# -ge 2 ] || { err "Missing value for --host"; exit 1; }
      HOST="$2"
      shift 2
      ;;
    --host=*)
      HOST="${1#*=}"
      shift
      ;;
    --cn)
      USE_CN=true
      shift
      ;;
    --no-browser)
      NO_BROWSER=true
      shift
      ;;
    --foreground)
      FOREGROUND=true
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      err "Unknown option: $1"
      printf "\n"
      usage
      exit 1
      ;;
  esac
done

# Validate port number
if ! [[ "$PORT" =~ ^[0-9]+$ ]] || [ "$PORT" -lt 1 ] || [ "$PORT" -gt 65535 ]; then
  err "Invalid port number: $PORT (must be 1-65535)"
  exit 1
fi

if [ "$USE_CN" = true ]; then
  export HF_ENDPOINT="$HF_MIRROR_URL"
  info "China acceleration enabled (PyPI: Tsinghua mirror, HF_ENDPOINT=$HF_ENDPOINT)"
fi

# Detect LAN IP for display
detect_lan_ip() {
  local ip=""
  if command -v ip >/dev/null 2>&1; then
    ip="$(ip route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") {print $(i+1); exit}}' || true)"
  fi
  if [ -z "$ip" ] && command -v hostname >/dev/null 2>&1; then
    ip="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
  fi
  if [ -z "$ip" ] && [ "$(uname -s)" = "Darwin" ] && command -v ipconfig >/dev/null 2>&1; then
    ip="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
  fi
  printf "%s" "$ip"
}

print_banner() {
  local port="$1"
  local mode="$2"
  local lan_ip
  lan_ip="$(detect_lan_ip)"
  local ssh_host="${lan_ip:-<server-ip>}"
  local current_user
  current_user="$(whoami 2>/dev/null || echo '<user>')"

  printf "\n"
  printf "${C_GREEN}${C_BOLD}======================================================================${C_RESET}\n"
  printf "${C_GREEN}${C_BOLD}  AstralEdge Range Studio is running!${C_RESET}\n"
  printf "${C_GREEN}${C_BOLD}======================================================================${C_RESET}\n"
  printf "  ${C_BOLD}Local URL:${C_RESET}       http://localhost:%s\n" "$port"
  if [ -n "$lan_ip" ] && [ "$HOST" = "0.0.0.0" ]; then
    printf "  ${C_BOLD}LAN URL:${C_RESET}         http://%s:%s\n" "$lan_ip" "$port"
  elif [ "$HOST" != "0.0.0.0" ] && [ "$HOST" != "127.0.0.1" ]; then
    printf "  ${C_BOLD}Bind URL:${C_RESET}        http://%s:%s\n" "$HOST" "$port"
  fi
  printf "  ${C_BOLD}SSH Tunnel:${C_RESET}      ssh -L %s:127.0.0.1:%s %s@%s\n" "$port" "$port" "$current_user" "$ssh_host"
  if [ "$mode" = "background" ]; then
    printf "  ${C_BOLD}Log File:${C_RESET}        %s\n" "$LOG_FILE"
    printf "  ${C_BOLD}Stop Command:${C_RESET}    ./stop.sh\n"
  else
    printf "  ${C_BOLD}Mode:${C_RESET}            Foreground (press Ctrl+C to stop)\n"
  fi
  printf "${C_GREEN}${C_BOLD}======================================================================${C_RESET}\n\n"
}

open_browser() {
  local url="$1"
  if [ "$NO_BROWSER" = true ]; then
    return 0
  fi
  if [ "$(uname -s)" = "Darwin" ] && command -v open >/dev/null 2>&1; then
    open "$url" >/dev/null 2>&1 &
    info "Opened browser at $url"
  elif { [ -n "${DISPLAY:-}" ] || [ -n "${WAYLAND_DISPLAY:-}" ]; } && command -v xdg-open >/dev/null 2>&1; then
    nohup xdg-open "$url" >/dev/null 2>&1 < /dev/null &
    info "Opened browser at $url"
  fi
}

# 1. Check for existing running instance
if [ -f "$PID_FILE" ]; then
  OLD_PID="$(tr -d '[:space:]' < "$PID_FILE" 2>/dev/null || true)"
  if [ -n "$OLD_PID" ] && kill -0 "$OLD_PID" 2>/dev/null; then
    OLD_PORT="$PORT"
    if [ -f "$PORT_FILE" ]; then
      OLD_PORT="$(tr -d '[:space:]' < "$PORT_FILE" 2>/dev/null || echo "$PORT")"
    fi
    warn "AstralEdge Range Studio is already running (PID: $OLD_PID)."
    print_banner "$OLD_PORT" "background"
    exit 0
  else
    rm -f "$PID_FILE" "$PORT_FILE"
  fi
fi

# 2. Pre-flight checks
info "Running pre-flight environment checks..."

# 2a. Docker CLI & Daemon
if ! command -v docker >/dev/null 2>&1; then
  err "Docker CLI not found."
  printf "  Please install Docker first:\n" >&2
  printf "    Linux: https://docs.docker.com/engine/install/\n" >&2
  printf "    macOS: https://docs.docker.com/desktop/install/mac-install/\n" >&2
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  err "Cannot connect to the Docker daemon."
  printf "  Possible fixes:\n" >&2
  printf "    1) Start Docker service:  sudo systemctl start docker  (or open Docker Desktop on macOS)\n" >&2
  printf "    2) Grant user permission: sudo usermod -aG docker %s && newgrp docker\n" "$(whoami 2>/dev/null || echo '$USER')" >&2
  exit 1
fi
ok "Docker daemon is reachable."

# 2b. Docker Compose v2
if ! docker compose version >/dev/null 2>&1; then
  err "Docker Compose v2 ('docker compose') is not available."
  printf "  Please install the docker-compose-plugin:\n" >&2
  printf "    Ubuntu/Debian: sudo apt-get update && sudo apt-get install -y docker-compose-plugin\n" >&2
  exit 1
fi
COMPOSE_VER="$(docker compose version --short 2>/dev/null || docker compose version | head -n1)"
ok "Docker Compose available ($COMPOSE_VER)."

# 2c. Detect uv BEFORE strict system Python 3.12 check
UV_BIN=""
for cand in \
  "$(command -v uv 2>/dev/null || true)" \
  "$HOME/.local/bin/uv" \
  "$HOME/.cargo/bin/uv"
do
  if [ -n "$cand" ] && [ -x "$cand" ]; then
    UV_BIN="$cand"
    break
  fi
done
if [ -n "$UV_BIN" ]; then
  ok "uv detected ($UV_BIN) — will use fast environment setup."
fi

# 2d. Python 3.12+ (if uv is available, allow uv to bootstrap Python 3.12 automatically)
PYTHON_BIN=""
for cand in \
  "$(command -v python3.12 2>/dev/null || true)" \
  "$(command -v python3 2>/dev/null || true)" \
  "$HOME/.local/bin/python3.12"
do
  [ -n "$cand" ] && [ -x "$cand" ] || continue
  if "$cand" -c 'import sys; raise SystemExit(0 if sys.version_info >= (3, 12) else 1)' 2>/dev/null; then
    PYTHON_BIN="$cand"
    break
  fi
done

if [ -n "$PYTHON_BIN" ]; then
  PY_VER="$("$PYTHON_BIN" -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}")')"
  ok "Python $PY_VER found ($PYTHON_BIN)."
elif [ -n "$UV_BIN" ]; then
  info "No system Python 3.12+ found; uv will automatically provision Python 3.12 for .venv."
else
  err "Python 3.12+ is required, but neither Python 3.12+ nor uv was found."
  printf "  Checked: python3.12, python3, \$HOME/.local/bin/python3.12\n" >&2
  printf "  Fix options:\n" >&2
  printf "    1) Install uv (recommended, auto-manages Python 3.12):\n" >&2
  printf "         curl -LsSf https://astral.sh/uv/install.sh | sh\n" >&2
  printf "    2) Or install Python 3.12+ and python3.12-venv from your OS package manager.\n" >&2
  exit 1
fi

# 2e. Host resources (CPU / RAM / Disk)
print_host_resources() {
  local os_name cpu_cores mem_total_gb mem_avail_gb disk_avail
  os_name="$(uname -s)"
  cpu_cores="unknown"
  mem_total_gb=0
  mem_avail_gb="N/A"
  disk_avail="unknown"

  if [ "$os_name" = "Linux" ]; then
    cpu_cores="$(nproc 2>/dev/null || echo 'unknown')"
    if [ -r /proc/meminfo ]; then
      mem_total_gb="$(awk '/^MemTotal:/ {printf "%d", int(($2 + 524288) / 1048576)}' /proc/meminfo)"
      mem_avail_gb="$(awk '/^MemAvailable:/ {printf "%.1f", $2 / 1048576}' /proc/meminfo) GB"
    fi
    disk_avail="$(df -h "$SCRIPT_DIR" 2>/dev/null | awk 'NR==2 {print $4}' || echo 'unknown')"
  elif [ "$os_name" = "Darwin" ]; then
    cpu_cores="$(sysctl -n hw.ncpu 2>/dev/null || echo 'unknown')"
    local mem_bytes
    mem_bytes="$(sysctl -n hw.memsize 2>/dev/null || echo 0)"
    if [ "$mem_bytes" -gt 0 ] 2>/dev/null; then
      mem_total_gb="$(( (mem_bytes + 536870912) / 1073741824 ))"
    fi
    disk_avail="$(df -h "$SCRIPT_DIR" 2>/dev/null | awk 'NR==2 {print $4}' || echo 'unknown')"
  fi

  info "Host resources: CPU=${cpu_cores} cores | RAM=${mem_total_gb} GB (avail: ${mem_avail_gb}) | Disk free=${disk_avail}"
  if [ "$mem_total_gb" -gt 0 ] && [ "$mem_total_gb" -lt 16 ]; then
    warn "Total RAM is ${mem_total_gb} GB (< 16 GB). Multi-host enterprise ranges may be tight on memory."
  fi
}
print_host_resources

# 3. Initialize .venv and install dependencies
if [ ! -x "$VENV_DIR/bin/python" ]; then
  info "Creating Python virtual environment at $VENV_DIR..."
  if [ -n "$UV_BIN" ]; then
    if [ -n "$PYTHON_BIN" ]; then
      "$UV_BIN" venv --python "$PYTHON_BIN" "$VENV_DIR"
    else
      "$UV_BIN" venv --python 3.12 "$VENV_DIR"
    fi
  else
    if ! "$PYTHON_BIN" -m venv "$VENV_DIR"; then
      err "Failed to create virtual environment using '$PYTHON_BIN -m venv'."
      printf "  On Debian/Ubuntu, install the venv module and retry:\n" >&2
      printf "    sudo apt-get update && sudo apt-get install -y python3.12-venv\n" >&2
      printf "  Or install uv (no python3-venv package required):\n" >&2
      printf "    curl -LsSf https://astral.sh/uv/install.sh | sh\n" >&2
      rm -rf "$VENV_DIR"
      exit 1
    fi
  fi
  ok "Virtual environment created."
fi

VENV_PYTHON="$VENV_DIR/bin/python"

if [ ! -f "$REQ_FILE" ]; then
  err "Missing requirements.txt at $REQ_FILE"
  exit 1
fi

REQ_HASH="$("$VENV_PYTHON" -c 'import hashlib, pathlib, sys; print(hashlib.sha256(pathlib.Path(sys.argv[1]).read_bytes()).hexdigest())' "$REQ_FILE")"
INSTALLED_HASH=""
if [ -f "$DEPS_MARKER" ]; then
  INSTALLED_HASH="$(tr -d '[:space:]' < "$DEPS_MARKER" 2>/dev/null || true)"
fi

install_deps() {
  local index_url="$1"
  if [ -n "$UV_BIN" ]; then
    if [ -n "$index_url" ]; then
      "$UV_BIN" pip install --python "$VENV_PYTHON" --index-url "$index_url" -r "$REQ_FILE"
    else
      "$UV_BIN" pip install --python "$VENV_PYTHON" -r "$REQ_FILE"
    fi
  else
    if [ -n "$index_url" ]; then
      "$VENV_PYTHON" -m pip install --disable-pip-version-check --timeout 30 --index-url "$index_url" -r "$REQ_FILE"
    else
      "$VENV_PYTHON" -m pip install --disable-pip-version-check --timeout 30 -r "$REQ_FILE"
    fi
  fi
}

if [ "$INSTALLED_HASH" != "$REQ_HASH" ]; then
  PRIMARY_INDEX=""
  if [ "$USE_CN" = true ]; then
    PRIMARY_INDEX="$TSINGHUA_PYPI"
  elif [ -n "${PYPI_INDEX:-}" ]; then
    PRIMARY_INDEX="$PYPI_INDEX"
  fi

  if [ -n "$PRIMARY_INDEX" ]; then
    info "Installing Python dependencies from $PRIMARY_INDEX..."
  else
    info "Installing Python dependencies from default PyPI..."
  fi

  if install_deps "$PRIMARY_INDEX"; then
    printf "%s\n" "$REQ_HASH" > "$DEPS_MARKER"
    ok "Dependencies installed."
  else
    if [ "$PRIMARY_INDEX" != "$TSINGHUA_PYPI" ]; then
      warn "Primary PyPI install failed or timed out; retrying with Tsinghua mirror ($TSINGHUA_PYPI)..."
      if install_deps "$TSINGHUA_PYPI"; then
        printf "%s\n" "$REQ_HASH" > "$DEPS_MARKER"
        ok "Dependencies installed via Tsinghua mirror."
      else
        err "Failed to install Python dependencies even via mirror."
        exit 1
      fi
    else
      err "Failed to install Python dependencies."
      exit 1
    fi
  fi
else
  ok "Python dependencies already up to date."
fi

# 4. Port availability check (auto-increment if occupied)
is_port_free() {
  local host="$1"
  local port="$2"
  "$VENV_PYTHON" - "$host" "$port" <<'PY'
import socket, sys
host, port = sys.argv[1], int(sys.argv[2])
bind_host = "0.0.0.0" if host in ("", "0.0.0.0", "::") else host
s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
try:
    s.bind((bind_host, port))
except OSError:
    sys.exit(1)
finally:
    s.close()
sys.exit(0)
PY
}

ORIG_PORT="$PORT"
if ! is_port_free "$HOST" "$PORT"; then
  warn "Port $PORT is already in use; searching for next available port..."
  FOUND_PORT=""
  for offset in $(seq 1 20); do
    CAND_PORT=$((ORIG_PORT + offset))
    if [ "$CAND_PORT" -le 65535 ] && is_port_free "$HOST" "$CAND_PORT"; then
      FOUND_PORT="$CAND_PORT"
      break
    fi
  done
  if [ -z "$FOUND_PORT" ]; then
    err "No available port found in range $ORIG_PORT..$((ORIG_PORT + 20)). Please specify --port <PORT>."
    exit 1
  fi
  PORT="$FOUND_PORT"
  info "Switched to available port $PORT."
fi

# 5. Launch Uvicorn
mkdir -p "$DATA_DIR"

if [ "$FOREGROUND" = true ]; then
  print_banner "$PORT" "foreground"
  "$VENV_PYTHON" -m uvicorn backend.main:app --host "$HOST" --port "$PORT" &
  SERVER_PID=$!
  printf "%s\n" "$SERVER_PID" > "$PID_FILE"
  printf "%s\n" "$PORT" > "$PORT_FILE"
  cleanup_fg() {
    kill "$SERVER_PID" 2>/dev/null || true
    rm -f "$PID_FILE" "$PORT_FILE"
  }
  trap cleanup_fg EXIT INT TERM
  wait "$SERVER_PID"
  exit $?
fi

info "Starting AstralEdge Range Studio in background on ${HOST}:${PORT}..."
nohup "$VENV_PYTHON" -m uvicorn backend.main:app --host "$HOST" --port "$PORT" >> "$LOG_FILE" 2>&1 < /dev/null &
SERVER_PID=$!
printf "%s\n" "$SERVER_PID" > "$PID_FILE"
printf "%s\n" "$PORT" > "$PORT_FILE"

# 6. Health check loop (up to 25 seconds), matching --host
if [ "$HOST" = "0.0.0.0" ] || [ "$HOST" = "::" ] || [ -z "$HOST" ]; then
  HEALTH_HOST="127.0.0.1"
  BROWSER_URL="http://localhost:${PORT}"
else
  HEALTH_HOST="$HOST"
  if [[ "$HEALTH_HOST" == *:* ]]; then
    BROWSER_URL="http://[${HEALTH_HOST}]:${PORT}"
  else
    BROWSER_URL="http://${HEALTH_HOST}:${PORT}"
  fi
fi

if [[ "$HEALTH_HOST" == *:* ]]; then
  HEALTH_URL="http://[${HEALTH_HOST}]:${PORT}/api/system/info"
else
  HEALTH_URL="http://${HEALTH_HOST}:${PORT}/api/system/info"
fi

check_health() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsS --max-time 2 "$HEALTH_URL" >/dev/null 2>&1
  else
    "$VENV_PYTHON" -c "import urllib.request; urllib.request.urlopen('$HEALTH_URL', timeout=2)" >/dev/null 2>&1
  fi
}

READY=false
for _ in $(seq 1 25); do
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    err "Service process (PID $SERVER_PID) exited unexpectedly during startup."
    rm -f "$PID_FILE" "$PORT_FILE"
    if [ -f "$LOG_FILE" ]; then
      printf "\n--- Last 30 lines of %s ---\n" "$LOG_FILE" >&2
      tail -n 30 "$LOG_FILE" >&2
    fi
    exit 1
  fi
  if check_health; then
    READY=true
    break
  fi
  sleep 1
done

if [ "$READY" != true ]; then
  err "Timed out waiting 25s for $HEALTH_URL to become ready."
  if [ -f "$LOG_FILE" ]; then
    printf "\n--- Last 30 lines of %s ---\n" "$LOG_FILE" >&2
    tail -n 30 "$LOG_FILE" >&2
  fi
  if kill -0 "$SERVER_PID" 2>/dev/null; then
    warn "Stopping unresponsive startup process (PID $SERVER_PID) and cleaning up PID file..."
    kill -TERM "$SERVER_PID" 2>/dev/null || true
    for _ in $(seq 1 6); do
      kill -0 "$SERVER_PID" 2>/dev/null || break
      sleep 0.5
    done
    kill -KILL "$SERVER_PID" 2>/dev/null || true
  fi
  rm -f "$PID_FILE" "$PORT_FILE"
  exit 1
fi

print_banner "$PORT" "background"
open_browser "$BROWSER_URL"
