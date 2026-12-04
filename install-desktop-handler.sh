#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
BIN="$HOME/.local/bin"
APPS="$HOME/.local/share/applications"
mkdir -p "$BIN" "$APPS"
install -m 755 "$ROOT/scripts/pointdf-open" "$BIN/pointdf-open"
cat > "$APPS/pointdf-url-handler.desktop" <<EOF
[Desktop Entry]
Name=Pointdf PDF Link Handler
Comment=Open ICAI PDF links in Pointdf
Type=Application
NoDisplay=true
Terminal=false
Exec=$BIN/pointdf-open %u
MimeType=x-scheme-handler/pointdf;
EOF
update-desktop-database "$APPS" >/dev/null 2>&1 || true
xdg-mime default pointdf-url-handler.desktop x-scheme-handler/pointdf
echo "Installed pointdf:// handler. Start Pointdf with ./start.sh before opening links."
