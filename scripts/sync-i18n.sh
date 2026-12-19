#!/usr/bin/env bash
# Copies the desktop's dictionaries (renderer/js/i18n/{pt-BR,es,ar}.js) byte for byte into
# src/i18n/, so every text the phone shares with the desktop is translated as the desktop has it.
# The phone's own texts live in src/screens/<area>/strings.ts and are never touched here.
#   scripts/sync-i18n.sh <desktop checkout>
set -euo pipefail
cd "$(dirname "$0")/.."
DESKTOP="${1:?path to a Capy desktop checkout}"
for code in pt-BR es ar; do
  cp "$DESKTOP/renderer/js/i18n/$code.js" "src/i18n/$code.js"
done
echo "copied pt-BR, es, ar from $DESKTOP ($(git -C "$DESKTOP" rev-parse --short HEAD 2>/dev/null || echo '?') + working tree)"
