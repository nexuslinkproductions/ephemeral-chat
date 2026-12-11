#!/usr/bin/env bash
# Linux launcher for the browser build: installs the red knot icon and an "Ephemeral Chat" app entry that opens
# ../ephemeral-chat-v2.html from this checkout in its own Chromium profile with extensions off (the live test rule:
# an extension can read the page). Rerun after moving the checkout. Needs chromium (or set BROWSER=google-chrome).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
html=$(cd "$here/.." && pwd)/ephemeral-chat-v2.html
[ -f "$html" ] || { echo "missing $html" >&2; exit 1; }
icons=${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor
apps=${XDG_DATA_HOME:-$HOME/.local/share}/applications
install -Dm644 "$here/ephemeral-chat.svg" "$icons/scalable/apps/ephemeral-chat.svg"
install -Dm644 "$here/ephemeral-chat-512.png" "$icons/512x512/apps/ephemeral-chat.png"
mkdir -p "$apps"
cat > "$apps/ephemeral-chat.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Ephemeral Chat
Comment=Serverless WebRTC chat (own browser profile, no extensions)
Exec=${BROWSER:-chromium} --user-data-dir=$HOME/.config/chromium-ephemeral --no-first-run --disable-extensions --app=file://$html
Icon=ephemeral-chat
StartupWMClass=chrome-_${html//\//_}-Default
Terminal=false
Categories=Network;Chat;
EOF
command -v gtk-update-icon-cache >/dev/null && gtk-update-icon-cache -f -t "$icons" >/dev/null 2>&1 || true
command -v update-desktop-database >/dev/null && update-desktop-database "$apps" >/dev/null 2>&1 || true
echo "Installed: search \"Ephemeral Chat\" in your app launcher. Opens $html"
