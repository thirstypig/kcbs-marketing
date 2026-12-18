#!/usr/bin/env bash
# Renders the people-facing guides in docs/src/*.html to docs/*.pdf with headless Chrome.
# Run after editing a guide: npm run docs:pdf
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
[ -x "$CHROME" ] || { echo "Google Chrome not found; set CHROME=/path/to/chrome"; exit 1; }
for src in docs/src/*-guide.html; do
  out="docs/$(basename "${src%.html}").pdf"
  "$CHROME" --headless --disable-gpu --no-pdf-header-footer --print-to-pdf="$out" "file://$PWD/$src" 2>/dev/null
  echo "wrote $out"
done
