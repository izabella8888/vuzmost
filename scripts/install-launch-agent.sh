#!/bin/bash
set -euo pipefail

project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
node_bin="$project_dir/../.tools/node-v24.22.3-darwin-arm64/bin"
node="$node_bin/node"
label=local.vuzmost
domain="gui/$(id -u)"
agent_dir="$HOME/Library/LaunchAgents"
agent="$agent_dir/$label.plist"

if [[ ! -x "$node" || ! -f "$project_dir/node_modules/next/dist/bin/next" ]]; then
  echo "Для запуска нужны локальный Node.js и установленные зависимости ВузМоста." >&2
  exit 1
fi

export PATH="$node_bin:/usr/bin:/bin:/usr/sbin:/sbin"
cd "$project_dir"
mkdir -p var
config="$(mktemp -d)"
trap 'rm -f "$config/$label.plist"; rmdir "$config"' EXIT
plist="$config/$label.plist"

plutil -create xml1 "$plist"
plutil -insert Label -string "$label" "$plist"
plutil -insert WorkingDirectory -string "$project_dir" "$plist"
plutil -insert EnvironmentVariables -xml '<dict/>' "$plist"
plutil -insert EnvironmentVariables.PATH -string "$PATH" "$plist"
giga_ca="${NODE_EXTRA_CA_CERTS:-$project_dir/var/certs/russian_trusted_root_ca_pem.crt}"
if [[ -n "${NODE_EXTRA_CA_CERTS:-}" && ! -r "$giga_ca" ]]; then
  echo "Не удалось прочитать сертификат из NODE_EXTRA_CA_CERTS." >&2
  exit 1
fi
if [[ -r "$giga_ca" ]]; then
  giga_ca="$(cd "$(dirname "$giga_ca")" && pwd -P)/$(basename "$giga_ca")"
  plutil -insert EnvironmentVariables.NODE_EXTRA_CA_CERTS -string "$giga_ca" "$plist"
fi
plutil -insert ProgramArguments -xml '<array/>' "$plist"
index=0
for arg in "$node" "$project_dir/node_modules/next/dist/bin/next" dev --hostname 127.0.0.1 --port 3018; do
  plutil -insert "ProgramArguments.$index" -string "$arg" "$plist"
  index=$((index + 1))
done
plutil -insert RunAtLoad -bool true "$plist"
plutil -insert KeepAlive -bool true "$plist"
plutil -insert ThrottleInterval -integer 10 "$plist"
plutil -insert StandardOutPath -string "$project_dir/var/launchd.log" "$plist"
plutil -insert StandardErrorPath -string "$project_dir/var/launchd.log" "$plist"
plutil -lint "$plist"

if ! launchctl print "$domain/$label" >/dev/null 2>&1 && lsof -nP -iTCP:3018 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Порт 3018 занят. Остановите запущенный вручную сервер и повторите команду." >&2
  exit 1
fi

mkdir -p "$agent_dir"
install -m 644 "$plist" "$agent"
if launchctl print "$domain/$label" >/dev/null 2>&1; then
  launchctl bootout "$domain/$label"
fi
launchctl enable "$domain/$label"
launchctl bootstrap "$domain" "$agent"

for ((attempt=0; attempt<30; attempt++)); do
  if curl --noproxy '*' -fsS --max-time 1 http://127.0.0.1:3018/api/health >/dev/null 2>&1; then
    echo "ВузМост работает: http://127.0.0.1:3018/"
    exit 0
  fi
  sleep 1
done
echo "Агент загружен, но сервер пока не ответил. Журнал: $project_dir/var/launchd.log" >&2
exit 1
