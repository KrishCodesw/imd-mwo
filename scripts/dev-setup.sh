#!/usr/bin/env bash
# Dev setup after a system restart.
#
# Brings the local environment back up in one command: Docker, PostgreSQL,
# dependencies, Prisma client, the API and the frontend. Safe to run repeatedly.
#
#   ./scripts/dev-setup.sh            prepare everything and start the servers
#   ./scripts/dev-setup.sh --pull     also fast-forward main before starting
#   ./scripts/dev-setup.sh --status   show what is running
#   ./scripts/dev-setup.sh --stop     stop the API and frontend
#
# On Windows, double-click scripts/dev-setup.cmd or run this from Git Bash.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

case "$(uname -s)" in
  MINGW* | MSYS* | CYGWIN*) IS_WINDOWS=1 ;;
  *) IS_WINDOWS=0 ;;
esac

DEV_DIR="$REPO_ROOT/.dev"
LOG_DIR="$DEV_DIR/logs"
PID_DIR="$DEV_DIR/pids"

API_HEALTH_URL="http://localhost:4000/health"
WEB_URL="http://localhost:3000"

DOCKER_WAIT_SECONDS="${DOCKER_WAIT_SECONDS:-240}"
SERVER_WAIT_SECONDS="${SERVER_WAIT_SECONDS:-180}"

DO_PULL=0
MODE="setup"

log() { printf '  %s\n' "$*"; }
step() { printf '\n==> %s\n' "$*"; }
warn() { printf '  ! %s\n' "$*" >&2; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

usage() {
  cat <<'EOF'
Dev setup after a system restart.

Usage:
  ./scripts/dev-setup.sh [options]

Options:
  --pull       Fast-forward main from origin first (skipped on a dirty tree
               or a feature branch)
  --status     Show the state of Docker, the database, the API and the frontend
  --stop       Stop the API and the frontend
  -h, --help   Show this help

Environment:
  DOCKER_DESKTOP_PATH   Path to Docker Desktop.exe if it is not in a default place
  DOCKER_WAIT_SECONDS   How long to wait for Docker to start (default 240)
  SERVER_WAIT_SECONDS   How long to wait for the servers (default 180)

Logs are written to .dev/logs/. Pid files are kept in .dev/pids/.
EOF
}

for arg in "$@"; do
  case "$arg" in
    --pull) DO_PULL=1 ;;
    --status) MODE="status" ;;
    --stop) MODE="stop" ;;
    -h | --help) usage; exit 0 ;;
    *) die "unknown option: $arg (try --help)" ;;
  esac
done

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

require_command() {
  command -v "$1" >/dev/null 2>&1 || die "$1 is not on PATH. $2"
}

is_up() {
  curl -sf -o /dev/null --max-time 3 "$1" >/dev/null 2>&1
}

docker_desktop_path() {
  if [ -n "${DOCKER_DESKTOP_PATH:-}" ]; then
    printf '%s' "$DOCKER_DESKTOP_PATH"
    return 0
  fi
  local candidate
  for candidate in \
    "/c/Program Files/Docker/Docker/Docker Desktop.exe" \
    "/c/Program Files (x86)/Docker/Docker/Docker Desktop.exe" \
    "$HOME/AppData/Local/Docker/Docker Desktop.exe"; do
    if [ -f "$candidate" ]; then
      printf '%s' "$candidate"
      return 0
    fi
  done
  return 1
}

db_container() {
  docker compose ps -q db 2>/dev/null | head -n 1
}

db_health() {
  local container
  container="$(db_container)"
  [ -n "$container" ] || {
    printf 'missing'
    return
  }
  docker inspect \
    --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' \
    "$container" 2>/dev/null || printf 'unknown'
}

wait_for_db() {
  local deadline=$((SECONDS + DOCKER_WAIT_SECONDS))
  local status
  while :; do
    status="$(db_health)"
    case "$status" in
      healthy) log "PostgreSQL is healthy."; return 0 ;;
      unhealthy) die "PostgreSQL container is unhealthy. Check: docker compose logs db" ;;
    esac
    if [ "$SECONDS" -ge "$deadline" ]; then
      die "PostgreSQL did not become healthy within ${DOCKER_WAIT_SECONDS}s (last status: $status)."
    fi
    sleep 3
  done
}

docker_desktop_running() {
  local tasklist="/c/Windows/System32/tasklist.exe"
  [ -x "$tasklist" ] || return 1
  "$tasklist" //FI "IMAGENAME eq Docker Desktop.exe" //FO CSV 2>/dev/null |
    grep -q '"Docker Desktop.exe"'
}

ensure_docker() {
  if docker info >/dev/null 2>&1; then
    log "Docker is running."
    return 0
  fi

  local docker_desktop
  if ! docker_desktop="$(docker_desktop_path)"; then
    die "Docker is not running and Docker Desktop was not found.
Set DOCKER_DESKTOP_PATH to Docker Desktop.exe, or start Docker yourself."
  fi

  if docker_desktop_running; then
    # Launching a second instance while one is wedged makes Docker Desktop
    # refuse with "Some remaining processes cannot be terminated".
    warn "Docker Desktop is running but its engine is not responding."
    warn "Waiting for it. If this times out, quit Docker Desktop from the tray"
    warn "(or end Docker Desktop.exe, com.docker.backend.exe, com.docker.build.exe"
    warn "and run 'wsl --terminate docker-desktop'), then run this script again."
  else
    log "Starting Docker Desktop..."
    "$docker_desktop" >/dev/null 2>&1 &
    disown 2>/dev/null || true
  fi

  local deadline=$((SECONDS + DOCKER_WAIT_SECONDS))
  while ! docker info >/dev/null 2>&1; do
    if [ "$SECONDS" -ge "$deadline" ]; then
      die "Docker did not respond within ${DOCKER_WAIT_SECONDS}s.
Quit Docker Desktop completely, then run this script again. If Docker is wedged:
  taskkill //IM \"Docker Desktop.exe\" //F
  taskkill //IM \"com.docker.backend.exe\" //F
  taskkill //IM \"com.docker.build.exe\" //F
  wsl --terminate docker-desktop"
    fi
    sleep 5
  done
  log "Docker is ready."
}

# Kill a process and its children by pid. Only safe on Unix: Git Bash reports
# an MSYS id for a background job, not a Windows pid, so use kill_win_tree there.
kill_tree() {
  local pid="$1"
  pkill -TERM -P "$pid" 2>/dev/null || true
  kill -TERM "$pid" 2>/dev/null || true
  sleep 1
  pkill -KILL -P "$pid" 2>/dev/null || true
  kill -KILL "$pid" 2>/dev/null || true
}

# Git Bash's ps reports the Windows pid in the WINPID column; that is the id
# taskkill and Task Manager use. $! is only an MSYS id.
winpid_of() {
  local pid="$1"
  [ "$IS_WINDOWS" = 1 ] || {
    printf '%s' "$pid"
    return 0
  }
  ps -p "$pid" 2>/dev/null | awk 'NR == 2 { print $4 }' | tr -d '[:space:]'
}

# Kill a recorded Windows pid and its process tree. The pid is checked first:
# old pid files held MSYS ids and Windows reuses pids, so an unchecked taskkill
# could hit an unrelated process.
kill_win_tree() {
  local winpid="$1"
  local taskkill="/c/Windows/System32/taskkill.exe"
  local powershell="/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe"

  [ -x "$taskkill" ] && [ -n "$winpid" ] || return 1
  if [ -x "$powershell" ]; then
    "$powershell" -NoProfile -Command "
      \$p = Get-CimInstance Win32_Process -Filter 'ProcessId=$winpid' -ErrorAction SilentlyContinue
      if (-not \$p -or \$p.CommandLine -notmatch 'dev:(api|web)|tsx|next|server\.ts') { exit 1 }
    " >/dev/null 2>&1 || return 1
  fi
  "$taskkill" //PID "$winpid" //T //F >/dev/null 2>&1
}

# Kill every node process that belongs to this project's dev servers. Returns 0
# if anything was killed. Older versions of this script only killed the process
# holding port 3000/4000; tsx and next then respawned it, so watches piled up.
kill_win_dev_processes() {
  local powershell="/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe"
  local taskkill="/c/Windows/System32/taskkill.exe"
  local pids pid

  [ -x "$powershell" ] && [ -x "$taskkill" ] || return 1
  pids="$("$powershell" -NoProfile -Command '
    Get-CimInstance Win32_Process -Filter "Name = '\''node.exe'\''" |
      Where-Object {
        $_.CommandLine -and (
          $_.CommandLine -match "npm-cli\.js.*run dev:(api|web)" -or
          $_.CommandLine -match "npm-cli\.js.*run dev --workspace @imd-mwo/(api|web)" -or
          $_.CommandLine -match "tsx.*watch.*src[\\/]server\.ts" -or
          $_.CommandLine -match "next.*\bdev\b"
        )
      } |
      ForEach-Object { $_.ProcessId }
  ' 2>/dev/null | tr -d '\r' | sort -u)"

  [ -n "$pids" ] || return 1
  for pid in $pids; do
    "$taskkill" //PID "$pid" //T //F >/dev/null 2>&1 || true
  done
  return 0
}

# Kill whatever listens on a port. Returns 0 if something was found.
# On Windows the pid Bash reports for a background job is an MSYS id, not a
# Windows pid, so the listening port is the reliable handle.
kill_port() {
  local port="$1"
  local taskkill="/c/Windows/System32/taskkill.exe"
  local netstat="/c/Windows/System32/netstat.exe"
  local pids pid

  if [ -x "$netstat" ] && [ -x "$taskkill" ]; then
    pids="$("$netstat" -ano 2>/dev/null |
      awk -v p=":$port" '$1 == "TCP" && $2 ~ p "$" && $4 == "LISTENING" { print $5 }' |
      sort -u)"
    [ -n "$pids" ] || return 1
    for pid in $pids; do
      "$taskkill" //PID "$pid" //T //F >/dev/null 2>&1 || true
    done
    return 0
  fi

  if command -v lsof >/dev/null 2>&1; then
    pids="$(lsof -ti "tcp:$port" 2>/dev/null || true)"
    [ -n "$pids" ] || return 1
    # shellcheck disable=SC2086
    kill -TERM $pids 2>/dev/null || true
    return 0
  fi

  return 1
}

start_app() {
  local name="$1" script="$2" url="$3"

  if is_up "$url"; then
    log "$name is already running at $url"
    return 0
  fi

  mkdir -p "$LOG_DIR" "$PID_DIR"
  nohup npm run "$script" >"$LOG_DIR/$name.log" 2>&1 &
  local pid=$!
  local winpid
  winpid="$(winpid_of "$pid")"
  echo "${winpid:-$pid}" >"$PID_DIR/$name.pid"
  disown 2>/dev/null || true
  log "Started $name (pid ${winpid:-$pid}), log: .dev/logs/$name.log"
}

wait_for_app() {
  local name="$1" url="$2"
  local deadline=$((SECONDS + SERVER_WAIT_SECONDS))
  while ! is_up "$url"; do
    if [ "$SECONDS" -ge "$deadline" ]; then
      printf '\n' >&2
      tail -n 20 "$LOG_DIR/$name.log" >&2 2>/dev/null || true
      die "$name did not respond at $url within ${SERVER_WAIT_SECONDS}s."
    fi
    sleep 2
  done
  log "$name is responding at $url"
}

stop_app() {
  local name="$1"
  local url="$2"
  local port="$3"
  local pidfile="$PID_DIR/$name.pid"
  local found=0

  if [ -f "$pidfile" ]; then
    local pid
    pid="$(cat "$pidfile")"
    if [ -n "$pid" ]; then
      if [ "$IS_WINDOWS" = 1 ]; then
        kill_win_tree "$pid" || true
      else
        kill_tree "$pid"
      fi
    fi
    rm -f "$pidfile"
  fi

  if kill_port "$port"; then
    found=1
    sleep 2
  fi

  if [ "$found" = 1 ]; then
    log "Stopped $name (port $port)"
  elif ! is_up "$url"; then
    log "$name was not running"
  else
    warn "$name is still responding at $url and no process was found to stop. Stop it manually."
  fi
}

# Prisma's query engine DLL is loaded and locked by the API process. On Windows
# npm install and prisma generate then fail with EPERM/EBUSY while the API is
# running, so a second run of this script has to stop the servers first.
stop_dev_servers() {
  if [ "$IS_WINDOWS" = 1 ] && kill_win_dev_processes; then
    rm -f "$PID_DIR/web.pid" "$PID_DIR/api.pid"
    # taskkill returns before Windows has released the engine file and ports.
    sleep 2
    kill_port 3000 >/dev/null 2>&1 || true
    kill_port 4000 >/dev/null 2>&1 || true
    log "Stopped dev servers."
    return 0
  fi
  stop_app "web" "$WEB_URL" 3000
  stop_app "api" "$API_HEALTH_URL" 4000
}

# The generated client is safe to reuse when it matches the installed Prisma
# version and is newer than the schema. Skipping an unnecessary generate avoids
# touching the locked query engine DLL at all.
prisma_client_is_fresh() {
  local client="node_modules/.prisma/client/index.js"
  local meta="node_modules/.prisma/client/package.json"
  local schema="services/api/prisma/schema.prisma"
  local installed generated

  [ -f "$client" ] && [ -f "$meta" ] && [ -f "$schema" ] || return 1
  [ "$client" -nt "$schema" ] || return 1
  installed="$(node -p "require('./node_modules/@prisma/client/package.json').version" 2>/dev/null || true)"
  generated="$(node -p "require('./node_modules/.prisma/client/package.json').version" 2>/dev/null || true)"
  [ -n "$installed" ] && [ "$installed" = "$generated" ]
}

generate_prisma_client() {
  local output

  if output="$(npm run prisma:generate 2>&1)"; then
    return 0
  fi
  case "$output" in
    *EPERM* | *EBUSY* | *"operation not permitted"*)
      warn "Prisma's engine file is locked by a running process."
      warn "Stopping the dev servers and retrying the client generation..."
      stop_dev_servers
      sleep 3
      if output="$(npm run prisma:generate 2>&1)"; then
        return 0
      fi
      ;;
  esac
  printf '%s\n' "$output" >&2
  return 1
}

# ---------------------------------------------------------------------------
# Modes
# ---------------------------------------------------------------------------

show_status() {
  step "Status"

  if docker info >/dev/null 2>&1; then
    log "Docker: running"
  else
    log "Docker: not running"
  fi

  local health
  health="$(db_health)"
  log "PostgreSQL: $health"

  if is_up "$API_HEALTH_URL"; then
    log "API: up at $API_HEALTH_URL"
  else
    log "API: down"
  fi

  if is_up "$WEB_URL"; then
    log "Frontend: up at $WEB_URL"
  else
    log "Frontend: down"
  fi
}

# ---------------------------------------------------------------------------

if [ "$MODE" = "status" ]; then
  show_status
  exit 0
fi

if [ "$MODE" = "stop" ]; then
  step "Stopping dev servers"
  stop_dev_servers
  printf '\nPostgreSQL is left running. Stop it with: docker compose down\n'
  exit 0
fi

step "Checking prerequisites"
require_command node "Install Node.js 22 or newer."
require_command npm "Install Node.js 22 or newer."
require_command docker "Install Docker Desktop."
require_command curl "curl is required to check the servers."

node_major="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$node_major" -lt 22 ]; then
  die "Node.js 22 or newer is required (found $(node -v))."
fi
log "Node $(node -v), npm $(npm -v)"
log "Repository: $REPO_ROOT"

if [ "$DO_PULL" = 1 ]; then
  step "Updating main"
  branch="$(git rev-parse --abbrev-ref HEAD)"
  if [ "$branch" != "main" ]; then
    warn "On branch '$branch', not 'main'. Skipping pull."
  elif [ -n "$(git status --porcelain)" ]; then
    warn "Working tree is not clean. Skipping pull."
  else
    git switch main
    git pull --ff-only origin main
  fi
fi

step "Environment file"
if [ -f .env ]; then
  log ".env already exists."
else
  cp .env.example .env
  log "Created .env from .env.example. It is local only and git-ignored."
fi

step "Docker"
ensure_docker

step "PostgreSQL"
if ! docker compose up -d --wait db >/dev/null 2>&1; then
  docker compose up -d db >/dev/null
  wait_for_db
fi
log "PostgreSQL is healthy."

step "Stopping running dev servers"
stop_dev_servers

step "Dependencies"
npm install --no-audit --no-fund

step "Prisma client"
if prisma_client_is_fresh; then
  log "Prisma client is up to date."
else
  generate_prisma_client
  log "Prisma client generated."
fi

step "Starting servers"
start_app "api" "dev:api" "$API_HEALTH_URL"
start_app "web" "dev:web" "$WEB_URL"

wait_for_app "api" "$API_HEALTH_URL"
wait_for_app "web" "$WEB_URL"

step "Ready"
cat <<EOF
  Frontend:  $WEB_URL
  API:       $API_HEALTH_URL
  API docs:  http://localhost:4000/docs

  Logs:      .dev/logs/api.log, .dev/logs/web.log
  Status:    ./scripts/dev-setup.sh --status
  Stop:      ./scripts/dev-setup.sh --stop
EOF
