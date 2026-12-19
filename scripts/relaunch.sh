#!/usr/bin/env bash
# Relaunches the dev build pointed at the one Metro (localhost:8081), with no alert:
#   scripts/relaunch.sh <simulator udid | android>
# iOS: the debug build asks RCTBundleURLProvider where Metro is; with RCT_jsLocation in the app's
# defaults it goes there directly, instead of probing the build machine's address (which fails
# under load and leaves "No script URL provided"). Android: adb reverse, then a fresh start.
# Run it inside the device lock.
set -euo pipefail
target="${1:?udid or android}"
if [ "$target" = android ]; then
  adb reverse tcp:8081 tcp:8081 >/dev/null
  adb shell am force-stop dev.ciranda.capy
  adb shell am start -n dev.ciranda.capy/.MainActivity >/dev/null
else
  xcrun simctl spawn "$target" defaults write dev.ciranda.capy RCT_jsLocation -string localhost:8081
  xcrun simctl terminate "$target" dev.ciranda.capy 2>/dev/null || true
  # Right after a boot SpringBoard may refuse the launch ("denied by service delegate"): try again
  for try in 1 2 3 4 5 6; do
    xcrun simctl launch "$target" dev.ciranda.capy >/dev/null 2>&1 && break
    sleep 5
  done
fi
echo "relaunched on $target"
