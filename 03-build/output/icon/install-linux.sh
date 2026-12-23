#!/usr/bin/env bash
# Linux launcher for the browser build: installs the red knot icon, the auto-sync launcher and an "Ephemeral Chat"
# app entry. Each start fetches the current build from main, checks its sha256 and opens it in its own Chromium
# profile with extensions off (an extension can read the page). Needs chromium (or set BROWSER=google-chrome).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
html=$here/../ephemeral-chat-v3.html
launcher_src=$here/../../../scripts/launch-and-update.sh
[ -f "$html" ] || { echo "missing $html" >&2; exit 1; }
[ -f "$launcher_src" ] || { echo "missing $launcher_src" >&2; exit 1; }
data=${XDG_DATA_HOME:-$HOME/.local/share}
dir=$data/ephemeral-chat
installed=$dir/ephemeral-chat-v3.html
icons=$data/icons/hicolor
apps=$data/applications
install -Dm755 "$launcher_src" "$dir/launch-and-update.sh"
# Seed for an offline first start. Never overwrite a copy the launcher may have updated.
[ -f "$installed" ] || install -m644 "$html" "$installed"
install -Dm644 "$here/ephemeral-chat.svg" "$icons/scalable/apps/ephemeral-chat.svg"
install -Dm644 "$here/ephemeral-chat-512.png" "$icons/512x512/apps/ephemeral-chat.png"
mkdir -p "$apps"
cat > "$apps/ephemeral-chat.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Ephemeral Chat
Comment=Serverless WebRTC chat (own browser profile, no extensions)
Exec=${BROWSER:+env BROWSER=$BROWSER }bash "$dir/launch-and-update.sh"
Icon=ephemeral-chat
StartupWMClass=chrome-_${installed//\//_}-Default
Terminal=false
Categories=Network;Chat;
EOF
command -v gtk-update-icon-cache >/dev/null && gtk-update-icon-cache -f -t "$icons" >/dev/null 2>&1 || true
command -v update-desktop-database >/dev/null && update-desktop-database "$apps" >/dev/null 2>&1 || true
echo "Installed: search \"Ephemeral Chat\" in your app launcher. It runs $installed"
