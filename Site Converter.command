#!/bin/sh
# macOS: double-click to start Site Converter from this folder (first time: right-click → Open).
# Needs nothing installed: if Node.js is missing or too old it asks once and downloads a private, verified copy.
cd "$(dirname "$0")" || exit 1
sh ./start.sh "$@"
CODE=$?
if [ $CODE -ne 0 ]; then printf '\nSite Converter could not start. See the message above. Press Return to close.'; read -r _; fi
exit $CODE
