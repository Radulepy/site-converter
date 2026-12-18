#!/bin/sh
# Start Site Converter from this folder (macOS and Linux). Needs nothing installed:
# if Node.js is missing or too old it asks once and downloads a private, verified copy.
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT" || exit 1
NODE="$(sh "$ROOT/scripts/launcher/ensure-node.sh" "$ROOT")" || exit 1
NODE_DIR="$(dirname "$NODE")"
export PATH="$NODE_DIR:$PATH"

if [ ! -f "$ROOT/dist/cli.js" ]; then
  echo "First start: getting Site Converter ready. This takes a few minutes, only once..."
  if [ ! -d "$ROOT/node_modules" ]; then
    "$NODE_DIR/npm" ci --no-audit --no-fund --loglevel=error || exit 1
  fi
  LOG="${TMPDIR:-/tmp}/site-converter-build.log"
  if ! "$NODE_DIR/npm" run build >"$LOG" 2>&1; then
    # packages installed earlier with an older Node can be incomplete: reinstall once
    if ! { "$NODE_DIR/npm" ci --no-audit --no-fund --loglevel=error && "$NODE_DIR/npm" run build >"$LOG" 2>&1; }; then
      cat "$LOG"; exit 1
    fi
  fi
  echo "Ready."; echo
fi
exec "$NODE" "$ROOT/dist/cli.js" "$@"
