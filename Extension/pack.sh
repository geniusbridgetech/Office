#!/bin/sh
# Builds Web/public/gbt-apply-extension.zip (what GBT Office's "Download extension" button serves).
set -e
cd "$(dirname "$0")"
OUT=../Web/public/gbt-apply-extension.zip
rm -f "$OUT"
zip -qr "$OUT" manifest.json background.js popup runner content lib icons README.md
echo "Built $OUT"
