#!/bin/sh
set -eu
binary="apps/desktop/src-tauri/backend/leocycle-backend"
data="$(mktemp -d)"
"$binary" serve --port 3411 --data-dir "$data" &
backend=$!
trap 'kill "$backend"' EXIT
base="http://127.0.0.1:3411"
curl -sf --retry 30 --retry-delay 1 --retry-connrefused "$base/api/health"
echo
token="$(curl -sf "$base/api/session" | sed 's/.*"token":"\([^"]*\)".*/\1/')"
curl -sf -o /dev/null -w 'web app: %{http_code}\n' "$base/"
curl -sf -o /dev/null -w 'routes: %{http_code}\n' -H "x-leocycle-token: $token" "$base/api/routes"
curl -sf -o /dev/null -w 'garmin status (keyring): %{http_code}\n' -H "x-leocycle-token: $token" "$base/api/garmin/status"
