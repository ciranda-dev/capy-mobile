#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
DESKTOP="${1:?path to a Capy desktop checkout}"
for code in pt-BR es ar; do
  cp "$DESKTOP/renderer/js/i18n/$code.js" "src/i18n/$code.js"
done
echo "copied pt-BR, es, ar from $DESKTOP ($(git -C "$DESKTOP" rev-parse --short HEAD 2>/dev/null || echo '?') + working tree)"
