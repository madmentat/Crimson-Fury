#!/usr/bin/env bash
# Crimson Fury launcher — один общий HTTP-сервер и окно Chrome.
# Сервер не привязан к конкретному окну: повторный запуск переиспользует
# живой порт, поэтому окно не остаётся без ассетов (арен, спрайтов).

GAME_DIR="$(cd -- "$(dirname -- "$0")" && pwd -P)"
GAME_VERSION="2.4.0"
USER_DIR="/tmp/crimsonfury-chrome-profile"
if [ ! -d "$USER_DIR" ] && [ -d /tmp/madkombat-chrome-profile ]; then USER_DIR=/tmp/madkombat-chrome-profile; fi
STATE_DIR="/tmp/crimsonfury-launcher"
PORT_FILE="$STATE_DIR/port"
PID_FILE="$STATE_DIR/server.pid"
LOCK_FILE="$STATE_DIR/lock"
SERVER_LOG="$STATE_DIR/server.log"
CHROME_LOG="$STATE_DIR/chrome.log"

cd "$GAME_DIR" || exit 1
mkdir -p "$USER_DIR" "$STATE_DIR"
chmod 700 "$STATE_DIR" 2>/dev/null || true

health() {
  local port="$1"
  [ -n "$port" ] || return 1
  local headers
  headers=$(curl -fsSI --max-time 1 "http://127.0.0.1:${port}/index.html" 2>/dev/null) || return 1
  printf '%s\n' "$headers" | grep -qi '^cache-control:.*no-store' || return 1
  printf '%s\n' "$headers" | grep -qi '^x-crimsonfury-server:' || return 1
  curl -fsS --max-time 1 "http://127.0.0.1:${port}/index.html" 2>/dev/null |
    grep -q '<title>CRIMSON FURY</title>'
}

find_free_port() {
  local port=$1
  while ss -tuln 2>/dev/null | grep -q ":${port} "; do
    port=$((port + 1))
    if [ "$port" -gt 8900 ]; then
      port=8765
      break
    fi
  done
  echo "$port"
}

# Сериализуем одновременные запуски, чтобы не поднять два сервера.
if command -v flock >/dev/null 2>&1; then
  exec 9>"$LOCK_FILE"
  flock 9
fi

port=""
[ -f "$PORT_FILE" ] && port=$(cat "$PORT_FILE" 2>/dev/null)

if ! health "$port"; then
  # Убираем только тот сервер, который записан в state.
  if [ -f "$PID_FILE" ]; then
    old_pid=$(cat "$PID_FILE" 2>/dev/null)
    if [ -n "$old_pid" ] && kill -0 "$old_pid" 2>/dev/null &&
       [ "$(readlink -f "/proc/$old_pid/cwd" 2>/dev/null)" = "$GAME_DIR" ] &&
       tr '\0' ' ' < "/proc/$old_pid/cmdline" 2>/dev/null | grep -q 'http.server'; then
      kill "$old_pid" 2>/dev/null || true
      sleep 0.2
    fi
  fi

  port=$(find_free_port 8765)
  # 9>&- закрывает унаследованный flock, иначе сервер удержит блокировку
  # после выхода лаунчера и следующий запуск повиснет.
  nohup python3 tools/serve.py "$port" 127.0.0.1 >"$SERVER_LOG" 2>&1 9>&- &
  server_pid=$!
  printf '%s\n' "$server_pid" > "$PID_FILE"
  printf '%s\n' "$port" > "$PORT_FILE"

  # Ждём, пока сервер реально начнёт отдавать игру.
  ready=0
  for _ in $(seq 1 50); do
    if health "$port"; then ready=1; break; fi
    if ! kill -0 "$server_pid" 2>/dev/null; then break; fi
    sleep 0.1
  done
  if [ "$ready" -ne 1 ]; then
    rm -f "$PORT_FILE" "$PID_FILE"
    if command -v notify-send >/dev/null 2>&1; then
      notify-send -a "Crimson Fury" "Crimson Fury" "Не удалось запустить локальный сервер. Смотрите $SERVER_LOG"
    fi
    exit 1
  fi
fi

URL="http://localhost:${port}/index.html?v=${GAME_VERSION}"

# Chrome может переиспользовать уже открытый процесс профиля и сразу
# вернуть управление — сервер при этом остаётся живым, потому что мы его
# больше не ждём и не убиваем.
nohup google-chrome-stable --app="$URL" \
  --window-size=980,580 --class=crimsonfury \
  --user-data-dir="$USER_DIR" \
  --no-first-run --no-default-browser-check \
  --disable-session-crashed-bubble \
  >"$CHROME_LOG" 2>&1 9>&- &

exit 0
