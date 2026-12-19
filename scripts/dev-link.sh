#!/usr/bin/env bash
set -euo pipefail
target="${1:?udid, booted or android}"
link="${2:?a capy://dev/… link}"
if [ "$target" = android ]; then
  adb shell am start -W -a android.intent.action.VIEW -d "'$link'" dev.ciranda.capy >/dev/null
else
  data="$(xcrun simctl get_app_container "$target" dev.ciranda.capy data)"
  mkdir -p "$data/Documents"
  printf '%s' "$link" > "$data/Documents/capy-dev-link.txt.tmp"
  mv "$data/Documents/capy-dev-link.txt.tmp" "$data/Documents/capy-dev-link.txt"
fi
echo "sent $link"
