#!/usr/bin/env bash
# Dev setup after a system restart.
#
# Brings the local environment back up in one command: local PostgreSQL,
# dependencies, Prisma client, database migrations + seed, the API and the
# frontend. Safe to run repeatedly.
#
# The Prisma client is only regenerated when the schema or the Prisma version
# changed. Regenerating replaces the query engine DLL, which Windows refuses
# while a process still has it loaded, so the running dev API (or any other
# process holding the engine) is stopped first and started again at the end.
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

SERVER_WAIT_SECONDS="${SERVER_WAIT_SECONDS:-180}"

# Prisma client artifacts.
PRISMA_CLIENT_DIR="$REPO_ROOT/node_modules/.prisma/client"
PRISMA_SCHEMA="$REPO_ROOT/services/api/prisma/schema.prisma"
PRISMA_STAMP="$DEV_DIR/prisma-client.stamp"

TASKKILL="/c/Windows/System32/taskkill.exe"

# Windows PowerShell is used to find the process that keeps the Prisma query
# engine open. It is optional: without it the script falls back to stopping the
# dev API and retrying.
POWERSHELL=""
if [ "$IS_WINDOWS" = 1 ]; then
  for candidate in \
    "/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe" \
    "/c/Program Files/PowerShell/7/pwsh.exe"; do
    if [ -x "$candidate" ]; then
      POWERSHELL="$candidate"
      break
    fi
  done
  if [ -z "$POWERSHELL" ] && command -v pwsh >/dev/null 2>&1; then
    POWERSHELL="$(command -v pwsh)"
  fi
fi

# PostgreSQL (local, not Docker). Port read from .env, default 5433.
PG_DEFAULT_PORT=5433
PG_BIN_DIR=""
PG_DATA_DIR=""
PG_PORT="$PG_DEFAULT_PORT"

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
  --status     Show the state of PostgreSQL, the API and the frontend
  --stop       Stop the API and the frontend
  -h, --help   Show this help

Environment:
  SERVER_WAIT_SECONDS   How long to wait for the servers (default 180)

Logs are written to .dev/logs/. Pid files are kept in .dev/pids/.

The Prisma client is regenerated only when services/api/prisma/schema.prisma or
the Prisma version changes. If the dev API is running at that moment it is
stopped so the engine file can be replaced, and it is started again afterwards.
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

# Read POSTGRES_PORT and DATABASE_URL from .env if present.
load_env_defaults() {
  if [ -f .env ]; then
    local pg_port
    pg_port="$(grep -E '^POSTGRES_PORT=' .env 2>/dev/null | cut -d= -f2- || true)"
    if [ -n "$pg_port" ]; then
      PG_PORT="$pg_port"
    fi
    PG_DATA_DIR="$(cygpath -u 'C:/Program Files/PostgreSQL/17/data' 2>/dev/null || printf '/c/Program Files/PostgreSQL/17/data')"
    PG_BIN_DIR="$(cygpath -u 'C:/Program Files/PostgreSQL/17/bin' 2>/dev/null || printf '/c/Program Files/PostgreSQL/17/bin')"
  else
    PG_DATA_DIR="/c/Program Files/PostgreSQL/17/data"
    PG_BIN_DIR="/c/Program Files/PostgreSQL/17/bin"
  fi
}

pg_ctl() {
  "$PG_BIN_DIR/pg_ctl.exe" "$@"
}

pg_isready() {
  "$PG_BIN_DIR/pg_isready.exe" -p "$PG_PORT" "$@"
}

pg_psql() {
  "$PG_BIN_DIR/psql.exe" -p "$PG_PORT" "$@"
}

postgres_running() {
  pg_isready -q >/dev/null 2>&1
}

start_postgres() {
  if postgres_running; then
    log "PostgreSQL is already running on port $PG_PORT."
    return 0
  fi

  if [ ! -x "$PG_BIN_DIR/pg_ctl.exe" ]; then
    die "PostgreSQL not found at $PG_BIN_DIR. Install PostgreSQL 17 (or 16) and re-run."
  fi
  if [ ! -d "$PG_DATA_DIR" ]; then
    die "PostgreSQL data directory not found at $PG_DATA_DIR."
  fi

  log "Starting PostgreSQL on port $PG_PORT..."
  pg_ctl -D "$PG_DATA_DIR" -l "$PG_DATA_DIR/pg.log" start >/dev/null 2>&1 || true

  local deadline=$((SECONDS + 60))
  while ! postgres_running; do
    if [ "$SECONDS" -ge "$deadline" ]; then
      die "PostgreSQL did not start within 60s. Check $PG_DATA_DIR/pg.log"
    fi
    sleep 2
  done
  log "PostgreSQL is running on port $PG_PORT."
}

ensure_roster_db() {
  step "Ensuring roster database and user"

  # Trust auth is required for the setup to create the user/database without a
  # pre-existing superuser password. This is dev-only.
  if ! pg_psql -U postgres -c "SELECT 1" >/dev/null 2>&1; then
    die "Cannot connect to PostgreSQL as postgres. Make sure pg_hba.conf uses trust for local connections."
  fi

  local user_exists db_exists
  user_exists="$(pg_psql -U postgres -tAc "SELECT 1 FROM pg_roles WHERE rolname='roster'" 2>/dev/null | tr -d '[:space:]' || true)"
  if [ "$user_exists" != "1" ]; then
    pg_psql -U postgres -c "CREATE USER roster WITH PASSWORD 'change-me';" >/dev/null
    log "Created PostgreSQL user 'roster'."
  else
    log "PostgreSQL user 'roster' already exists."
  fi

  db_exists="$(pg_psql -U postgres -tAc "SELECT 1 FROM pg_database WHERE datname='roster'" 2>/dev/null | tr -d '[:space:]' || true)"
  if [ "$db_exists" != "1" ]; then
    pg_psql -U postgres -c "CREATE DATABASE roster OWNER roster;" >/dev/null
    pg_psql -U postgres -c "GRANT ALL PRIVILEGES ON DATABASE roster TO roster;" >/dev/null
    log "Created PostgreSQL database 'roster'."
  else
    log "PostgreSQL database 'roster' already exists."
  fi
}

# Kill whatever listens on a port. Returns 0 if something was found.
kill_port() {
  local port="$1"
  local taskkill="$TASKKILL"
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

# ---------------------------------------------------------------------------
# Prisma client
# ---------------------------------------------------------------------------
#
# Prisma replaces the query engine by writing a temp file and renaming it over
# the old engine. On Windows that rename fails with EPERM/EBUSY while any
# process still has the old engine mapped -- usually the API dev server that is
# already running. So: generate only when the schema or Prisma version changed,
# and release the engine file before generating.

first_prisma_engine() {
  local f
  for f in "$PRISMA_CLIENT_DIR"/query_engine-windows.dll.node \
    "$PRISMA_CLIENT_DIR"/libquery_engine-*.node; do
    if [ -s "$f" ]; then
      printf '%s' "$f"
      return 0
    fi
  done
  return 1
}

to_windows_path() {
  if command -v cygpath >/dev/null 2>&1; then
    cygpath -w "$1"
  else
    printf '%s' "$1"
  fi
}

# Returns 0 when the file cannot be replaced right now.
file_is_locked() {
  local path="$1" probe="$1.lockprobe"

  [ -e "$path" ] || return 1

  if [ -n "$POWERSHELL" ]; then
    if "$POWERSHELL" -NoProfile -NonInteractive -Command \
      "try { \$f = [IO.File]::Open('$(to_windows_path "$path")', 'Open', 'ReadWrite', 'None'); \$f.Close(); exit 0 } catch { exit 1 }" \
      >/dev/null 2>&1; then
      return 1
    fi
    return 0
  fi

  if mv "$path" "$probe" 2>/dev/null; then
    mv "$probe" "$path" 2>/dev/null || true
    return 1
  fi
  return 0
}

wait_for_file_release() {
  local path="$1" timeout="${2:-15}"
  local deadline=$((SECONDS + timeout))

  while file_is_locked "$path"; do
    if [ "$SECONDS" -ge "$deadline" ]; then
      return 1
    fi
    sleep 1
  done
  return 0
}

# PIDs of processes that have the given file mapped (Windows only).
prisma_engine_holders() {
  local engine="$1" script="$DEV_DIR/tmp/file-holders.ps1" pids

  [ -n "$POWERSHELL" ] || return 1

  mkdir -p "$DEV_DIR/tmp"
  if [ ! -f "$script" ]; then
    cat >"$script" <<'PS1'
param([Parameter(Mandatory = $true)][string]$Path)
$target = [IO.Path]::GetFullPath($Path)
$found = New-Object System.Collections.Generic.List[int]
foreach ($process in (Get-Process -Name node, tsx, prisma -ErrorAction SilentlyContinue)) {
    try {
        foreach ($module in $process.Modules) {
            if ($module.FileName -and $module.FileName.Equals($target, [StringComparison]::OrdinalIgnoreCase)) {
                $found.Add($process.Id)
                break
            }
        }
    } catch { }
}
$found | Sort-Object -Unique
PS1
  fi

  pids="$("$POWERSHELL" -NoProfile -NonInteractive -ExecutionPolicy Bypass \
    -File "$(to_windows_path "$script")" -Path "$(to_windows_path "$engine")" 2>/dev/null |
    tr -d '\r' | grep -E '^[0-9]+$' || true)"

  [ -n "$pids" ] || return 1
  printf '%s\n' "$pids"
}

# Free the query engine so Prisma can replace it (Windows only).
release_prisma_engine() {
  local engine pids pid

  [ "$IS_WINDOWS" = 1 ] || return 0

  if kill_port 4000; then
    log "Stopped the dev API so the Prisma engine can be replaced."
    sleep 2
  fi

  engine="$(first_prisma_engine || true)"
  [ -n "$engine" ] || return 0
  file_is_locked "$engine" || return 0

  pids="$(prisma_engine_holders "$engine" || true)"
  if [ -z "$pids" ]; then
    warn "Cannot identify the process holding $(basename "$engine")."
    return 0
  fi

  for pid in $pids; do
    log "Stopping process $pid, which holds $(basename "$engine")."
    if [ -x "$TASKKILL" ]; then
      "$TASKKILL" //PID "$pid" //T //F >/dev/null 2>&1 || true
    else
      kill -9 "$pid" 2>/dev/null || true
    fi
  done

  if wait_for_file_release "$engine" 20; then
    log "Prisma engine released."
  else
    warn "$(basename "$engine") is still in use by another process."
  fi
}

# Temp copies left behind by a generate that failed midway.
remove_stale_prisma_files() {
  local f
  for f in "$PRISMA_CLIENT_DIR"/*.node.tmp* "$PRISMA_CLIENT_DIR"/*.node.bak; do
    [ -e "$f" ] || continue
    rm -f "$f" 2>/dev/null || true
  done
}

prisma_state_hash() {
  local prisma_version
  prisma_version="$(grep -m1 '"version"' "$REPO_ROOT/node_modules/prisma/package.json" 2>/dev/null || true)"
  {
    cat "$PRISMA_SCHEMA" 2>/dev/null || true
    printf '%s\n' "$prisma_version"
  } | if command -v sha1sum >/dev/null 2>&1; then
    sha1sum | cut -d' ' -f1
  else
    cksum | tr -s ' ' '-'
  fi
}

prisma_client_is_current() {
  local engine stamp

  engine="$(first_prisma_engine || true)"
  [ -n "$engine" ] || return 1
  [ -s "$PRISMA_CLIENT_DIR/index.js" ] || return 1
  [ -f "$PRISMA_STAMP" ] || return 1

  stamp="$(cat "$PRISMA_STAMP" 2>/dev/null || true)"
  [ -n "$stamp" ] || return 1
  [ "$stamp" = "$(prisma_state_hash)" ] || return 1
  return 0
}

prisma_error_is_lock() {
  printf '%s' "$1" | grep -qiE \
    'EPERM|operation not permitted|EBUSY|resource busy|access is denied|being used by another process'
}

ensure_prisma_client() {
  local attempt=1 max_attempts=4 output=""

  if prisma_client_is_current; then
    log "Prisma client is up to date."
    return 0
  fi

  remove_stale_prisma_files
  release_prisma_engine

  while [ "$attempt" -le "$max_attempts" ]; do
    if output="$(npm run prisma:generate 2>&1)"; then
      mkdir -p "$DEV_DIR"
      prisma_state_hash >"$PRISMA_STAMP"
      log "Prisma client generated."
      return 0
    fi

    if prisma_error_is_lock "$output"; then
      warn "Prisma engine is still in use (attempt $attempt/$max_attempts)."
      release_prisma_engine
      sleep "$((attempt * 2))"
      attempt=$((attempt + 1))
      continue
    fi
    break
  done

  printf '\n' >&2
  printf '%s\n' "$output" >&2
  die "prisma generate failed. Close anything using node_modules/.prisma/client (the API, tests, Prisma Studio) and re-run."
}

# Run a command quietly, but show its output when it fails.
run_quiet() {
  local label="$1"
  shift
  local output
  if ! output="$("$@" 2>&1)"; then
    printf '\n' >&2
    printf '%s\n' "$output" >&2
    die "$label failed. See the output above."
  fi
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
  echo "$pid" >"$PID_DIR/$name.pid"
  disown 2>/dev/null || true
  log "Started $name (pid $pid), log: .dev/logs/$name.log"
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
    if [ "$IS_WINDOWS" = 0 ] && [ -n "$pid" ]; then
      pkill -TERM -P "$pid" 2>/dev/null || true
      kill -TERM "$pid" 2>/dev/null || true
      sleep 1
      pkill -KILL -P "$pid" 2>/dev/null || true
      kill -KILL "$pid" 2>/dev/null || true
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

# ---------------------------------------------------------------------------
# Modes
# ---------------------------------------------------------------------------

show_status() {
  step "Status"

  if postgres_running; then
    log "PostgreSQL: running on port $PG_PORT"
  else
    log "PostgreSQL: not running"
  fi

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

  if prisma_client_is_current; then
    log "Prisma client: up to date"
  else
    log "Prisma client: regenerated on the next setup run"
  fi
}

# ---------------------------------------------------------------------------

load_env_defaults

if [ "$MODE" = "status" ]; then
  show_status
  exit 0
fi

if [ "$MODE" = "stop" ]; then
  step "Stopping dev servers"
  stop_app "web" "$WEB_URL" 3000
  stop_app "api" "$API_HEALTH_URL" 4000
  printf '\nPostgreSQL is left running. Stop it with:\n'
  printf '  "%s" -D "%s" stop\n' "$PG_BIN_DIR/pg_ctl.exe" "$PG_DATA_DIR"
  exit 0
fi

step "Checking prerequisites"
require_command node "Install Node.js 22 or newer."
require_command npm "Install Node.js 22 or newer."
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

step "PostgreSQL"
start_postgres
ensure_roster_db

step "Dependencies"
npm install --no-audit --no-fund

step "Prisma client"
ensure_prisma_client

step "Database migrations"
run_quiet "Migrations" npm run prisma:migrate:deploy --workspace @imd-mwo/api
log "Migrations applied."

step "Database seed"
run_quiet "Seed" npm run db:seed --workspace @imd-mwo/api
log "Seed data loaded."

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
