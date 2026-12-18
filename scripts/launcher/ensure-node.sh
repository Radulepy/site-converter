#!/bin/sh
# Finds a Node.js that Site Converter can use, or (after asking once) downloads a private copy.
# Used by "Site Converter.command" (macOS) and ./start.sh (Linux). Prints the path of node on stdout;
# messages go to stderr and the answer is read from the terminal. Exit code 1 = no Node (declined or failed).
# The private copy goes into the tool's own folder, shared with the website builder, and is checked against
# nodejs.org's SHA-256 fingerprints. The computer's own Node is never changed.
set -u
ROOT="$1"
say() { printf '%s\n' "$*" >&2; }

# version a >= b ?
ver_ge() { awk -v a="$1" -v b="$2" 'BEGIN { split(a, x, "."); split(b, y, "."); for (i = 1; i <= 3; i++) { if (x[i] + 0 > y[i] + 0) exit 0; if (x[i] + 0 < y[i] + 0) exit 1 } exit 0 }'; }

# Version needed: what the generated websites need (template/package.json engines.node), at least 22.12.
MIN="22.12.0"
T="$(sed -n 's/.*"node"[^0-9]*\([0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\).*/\1/p' "$ROOT/template/package.json" 2>/dev/null | head -n 1)"
if [ -n "$T" ] && ver_ge "$T" "$MIN"; then MIN="$T"; fi

node_version() { "$1" -p 'process.versions.node' 2>/dev/null | head -n 1; }

case "$(uname -s)" in
  Darwin) OS=darwin; HOME_DIR="${SITE_CONVERTER_HOME:-$HOME/Library/Application Support/site-converter}" ;;
  *) OS=linux; HOME_DIR="${SITE_CONVERTER_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/site-converter}" ;;
esac
case "$(uname -m)" in arm64 | aarch64) ARCH=arm64 ;; *) ARCH=x64 ;; esac
RUNTIMES="$HOME_DIR/runtimes"

# 1) chosen by the user
if [ -n "${SITE_CONVERTER_NODE:-}" ] && [ -x "$SITE_CONVERTER_NODE" ]; then
  V="$(node_version "$SITE_CONVERTER_NODE")"
  if [ -n "$V" ] && ver_ge "$V" "$MIN"; then echo "$SITE_CONVERTER_NODE"; exit 0; fi
fi
# 2) installed on the computer
SYS="$(command -v node 2>/dev/null || true)"
SYS_V=""
if [ -n "$SYS" ]; then
  SYS_V="$(node_version "$SYS")"
  if [ -n "$SYS_V" ] && ver_ge "$SYS_V" "$MIN"; then echo "$SYS"; exit 0; fi
fi
# 3) a private copy downloaded earlier (newest first)
if [ -d "$RUNTIMES" ]; then
  for D in $(ls -1 "$RUNTIMES" 2>/dev/null | grep "^node-v[0-9.]*-$OS-" | sort -t. -k1,1r -k2,2nr -k3,3nr); do
    V="$(echo "$D" | sed 's/^node-v\([0-9.]*\)-.*/\1/')"
    if [ -x "$RUNTIMES/$D/bin/node" ] && ver_ge "$V" "$MIN"; then echo "$RUNTIMES/$D/bin/node"; exit 0; fi
  done
fi

# 4) ask, then download
say ""
if [ -n "$SYS_V" ]; then say "Site Converter needs a newer Node.js (you have $SYS_V, it needs $MIN or newer)."
else say "Site Converter needs Node.js, a free program it runs on. It is not on this computer yet."; fi
say "It can download a private copy now (about 30 MB, checked against nodejs.org's fingerprints)."
say "It is used only by Site Converter. Nothing else on your computer changes."
say ""
printf 'Download it now? (Y/n) ' >&2
ANSWER=""
read -r ANSWER </dev/tty || ANSWER="n"
case "$(echo "$ANSWER" | tr '[:upper:]' '[:lower:]')" in
  "" | y | yes | da | j | ja) ;;
  *) say ""; say "Nothing was downloaded. Start Site Converter again when you are ready."; exit 1 ;;
esac

fail() {
  [ -n "${TMP:-}" ] && rm -rf "$TMP"
  say ""
  say "Could not download Node.js: $1"
  say "Check your internet connection and start Site Converter again, or install Node.js LTS from https://nodejs.org."
  exit 1
}
command -v curl >/dev/null 2>&1 || fail "curl is missing."
MIRROR="${SITE_CONVERTER_NODE_MIRROR:-https://nodejs.org/dist}"
MIRROR="${MIRROR%/}"
MAJOR="${MIN%%.*}"
mkdir -p "$RUNTIMES" || fail "cannot create $RUNTIMES"
TMP="$RUNTIMES/.tmp-$$"
rm -rf "$TMP" && mkdir -p "$TMP" || fail "cannot create a temporary folder"

say "Looking up the newest Node.js..."
curl -fsSL "$MIRROR/latest-v$MAJOR.x/SHASUMS256.txt" -o "$TMP/SHASUMS256.txt" || fail "could not reach $MIRROR"
LINE="$(grep -E "^[0-9a-f]{64} +\*?node-v[0-9.]+-$OS-$ARCH\.tar\.gz$" "$TMP/SHASUMS256.txt" | head -n 1)"
[ -n "$LINE" ] || fail "no Node.js $MAJOR download found for $OS $ARCH"
HASH="$(echo "$LINE" | awk '{print $1}')"
FILE="$(echo "$LINE" | awk '{print $2}' | sed 's/^\*//')"
VERSION="$(echo "$FILE" | sed 's/^node-v\([0-9.]*\)-.*/\1/')"
NAME="${FILE%.tar.gz}"
ver_ge "$VERSION" "$MIN" || fail "the newest Node.js $MAJOR ($VERSION) is older than $MIN"

say "Downloading Node.js $VERSION (one time)..."
curl -fL --progress-bar "$MIRROR/v$VERSION/$FILE" -o "$TMP/$FILE" || fail "download failed"
if command -v shasum >/dev/null 2>&1; then ACTUAL="$(shasum -a 256 "$TMP/$FILE" | awk '{print $1}')"
else ACTUAL="$(sha256sum "$TMP/$FILE" | awk '{print $1}')"; fi
[ "$ACTUAL" = "$HASH" ] || fail "the download could not be verified (fingerprint mismatch). Nothing was installed."

say "Unpacking..."
tar -xzf "$TMP/$FILE" -C "$TMP" || fail "could not unpack"
rm -rf "$RUNTIMES/$NAME"
mv "$TMP/$NAME" "$RUNTIMES/$NAME" || fail "could not move Node.js into place"
rm -rf "$TMP"
say "Node.js $VERSION is ready (private copy)."
say ""
echo "$RUNTIMES/$NAME/bin/node"
