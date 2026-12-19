#!/usr/bin/env bash
# Opens a dev link in a running dev build, with no tap:
#   scripts/dev-link.sh <simulator udid | booted | android> 'capy://dev/tab/settings'
# iOS: `simctl openurl` makes iOS ask "Open in “Capy”?", which nobody can tap on a simulator, so the
# link goes into a file in the app's Documents that a dev build reads, runs and deletes within a
# second (src/navigation/Navigator.tsx useDevLinks). Android: `am start -d` asks nothing.
# Run it inside the device lock.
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
