#!/usr/bin/env bash
# MacOS (Intel and Apple Silicon) and Linux (x86_64 and arm64) launcher:
# syncs the single-file app with main, verifies its sha256, and opens it cleanly.
# Offline, slow, or unreachable GitHub: opens the verified copy already on disk.
# Set EPHEMERAL_OFFLINE=1 to skip network sync, EPHEMERAL_NO_LAUNCH=1 to sync only,
# or EPHEMERAL_BROWSER=default to open via MacOS open / Linux xdg-open directly.
# Only replaces the HTML file, never itself. Rerun the install step to update this script.
set -euo pipefail

repo=nexuslinkproductions/ephemeral-chat
api=${EPHEMERAL_API:-https://api.github.com/repos/$repo/commits/main}
raw=${EPHEMERAL_RAW:-https://raw.githubusercontent.com/$repo}
dir=${XDG_DATA_HOME:-$HOME/.local/share}/ephemeral-chat
html=$dir/ephemeral-chat-v3.html
os_name=$(uname -s)
arch_name=$(uname -m)
tmp=

cleanup() {
  if [[ -n "$tmp" && -f "$tmp" ]]; then
    rm -f "$tmp"
  fi
}
trap cleanup EXIT

sha_of() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print $1}'
  elif command -v openssl >/dev/null 2>&1; then
    openssl dgst -sha256 "$1" | awk '{print $NF}'
  else
    echo "Error: no SHA-256 tool found (need sha256sum, shasum, or openssl)." >&2
    return 1
  fi
}

sync_app() {
  local head manifest want base current
  if ! command -v curl >/dev/null 2>&1; then
    echo "Error: curl is required to check for updates." >&2
    return 1
  fi
  head=$(curl -fsS --connect-timeout 2 --max-time 2 -H 'Accept: application/vnd.github.sha' -A 'ephemeral-chat-launcher' "$api") || return 1
  head=${head//$'\r'/}
  head=${head//$'\n'/}
  [[ $head =~ ^[0-9a-f]{40}$ ]] || return 1

  base=$raw/$head/03-build/output
  manifest=$(curl -fsS --connect-timeout 2 --max-time 2 -A 'ephemeral-chat-launcher' "$base/latest.json") || return 1
  want=$(sed -n 's/.*"sha256"[^0-9a-f]*\([0-9a-f]\{64\}\).*/\1/p' <<<"$manifest" | head -n 1)
  [[ $want =~ ^[0-9a-f]{64}$ ]] || return 1

  if [[ -f "$html" ]]; then
    current=$(sha_of "$html") || return 1
    if [[ "$current" == "$want" ]]; then
      return 0
    fi
  fi

  # Same directory as target so mv is an atomic rename on the same filesystem.
  tmp=$(mktemp "$dir/.download.XXXXXX") || return 1
  curl -fsS --connect-timeout 5 --max-time 20 -A 'ephemeral-chat-launcher' -o "$tmp" "$base/ephemeral-chat-v3.html" || return 1
  if [[ $(sha_of "$tmp") != "$want" ]]; then
    echo "Downloaded file failed the sha256 check, discarded." >&2
    return 1
  fi
  mv -f "$tmp" "$html" || return 1
  tmp=
  echo "Updated Ephemeral Chat (${os_name}/${arch_name}, sha256 $want)."
}

launch_chromium_macos() {
  local profile="$HOME/Library/Application Support/EphemeralChat/chromium-profile"
  local flags=(--user-data-dir="$profile" --no-first-run --disable-extensions --app="file://$html")
  local app root bin
  for app in "Google Chrome" "Brave Browser" "Chromium" "Microsoft Edge" "Vivaldi"; do
    for root in "/Applications" "$HOME/Applications" "/opt/homebrew/Caskroom" "/usr/local/Caskroom"; do
      bin="$root/$app.app/Contents/MacOS/$app"
      if [[ -x "$bin" ]]; then
        echo "Launching Ephemeral Chat on MacOS ($arch_name) with isolated $app profile."
        exec "$bin" "${flags[@]}"
      fi
    done
  done
  return 1
}

launch_chromium_linux() {
  local profile="${XDG_CONFIG_HOME:-$HOME/.config}/chromium-ephemeral"
  local flags=(--user-data-dir="$profile" --no-first-run --disable-extensions --app="file://$html")
  local preferred="" bin
  # $BROWSER counts only if it accepts Chromium flags.
  case "${BROWSER:-}" in
    *chrom*|*brave*|*edge*|*vivaldi*) preferred=$BROWSER ;;
  esac
  for bin in $preferred chromium google-chrome google-chrome-stable chromium-browser brave brave-browser vivaldi microsoft-edge; do
    if command -v "$bin" >/dev/null 2>&1; then
      echo "Launching Ephemeral Chat on Linux ($arch_name) with isolated $bin profile."
      exec "$bin" "${flags[@]}"
    fi
  done
  return 1
}

mkdir -p "$dir"
if [[ -z ${EPHEMERAL_OFFLINE:-} ]]; then
  if ! sync_app; then
    echo "Update check did not complete. Using the copy on disk." >&2
  fi
fi

if [[ ! -f "$html" ]]; then
  echo "No app on disk yet. Connect to the internet and run this again." >&2
  exit 1
fi

if [[ -n ${EPHEMERAL_NO_LAUNCH:-} ]]; then
  exit 0
fi

if [[ "${EPHEMERAL_BROWSER:-}" != "default" ]]; then
  if [[ "$os_name" == "Darwin" ]]; then
    launch_chromium_macos || true
  else
    launch_chromium_linux || true
  fi
fi

# Clean OS default browser fallback (MacOS open / Linux xdg-open)
if [[ "$os_name" == "Darwin" ]] && command -v open >/dev/null 2>&1; then
  echo "Opening Ephemeral Chat in your default MacOS browser (file://$html)."
  echo "Tip: for zero-extension isolation, install Chromium, Brave, or Chrome." >&2
  exec open "file://$html"
elif command -v xdg-open >/dev/null 2>&1; then
  echo "Opening Ephemeral Chat in your default Linux browser (file://$html)."
  echo "Tip: for zero-extension isolation, install Chromium, Brave, or Chrome." >&2
  exec xdg-open "file://$html"
fi

echo "No supported browser launcher found. Open this file directly: $html" >&2
exit 1
