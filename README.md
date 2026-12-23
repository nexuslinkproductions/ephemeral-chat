# Ephemeral Chat

The app is one file: [`03-build/output/ephemeral-chat-v3.html`](03-build/output/ephemeral-chat-v3.html). No install, no server needed for direct codes. Both people must use a Chromium browser (Chrome, Edge, Brave, Chromium). Codes from it start with `E3.1.`.

Older copies cannot connect to V3: `input/ephemeral-chat-v1.html` is V1, and `ephemeral-chat-v2.html` is V2 (codes start with `E2.1.`). Use the steps below once and you stay current.

## Get it and keep it current

The launcher checks `main` at every start, downloads a newer build only if its sha256 matches the release manifest (`03-build/output/latest.json`), then opens it. Offline or if GitHub is slow, it opens the copy you already have. The check shows your IP address to GitHub. Set `EPHEMERAL_OFFLINE=1` to skip it.

Windows (PowerShell). Installs the launcher with its icon on the desktop and in the Start menu, then opens it:

```powershell
irm https://raw.githubusercontent.com/nexuslinkproductions/ephemeral-chat/main/03-build/output/icon/install-windows.ps1 | iex
```

MacOS and Linux:

```sh
d="$HOME/.local/share/ephemeral-chat"; mkdir -p "$d" && curl -fsSL -o "$d/launch-and-update.sh" https://raw.githubusercontent.com/nexuslinkproductions/ephemeral-chat/main/scripts/launch-and-update.sh && bash "$d/launch-and-update.sh"
```

On Linux, from a checkout, `03-build/output/icon/install-linux.sh` adds an app entry with the icon that runs the launcher.

The launcher only replaces the app file, never itself. Rerun the install step to get a newer launcher.

Inside the app, the menu has **Check for Updates**. It contacts GitHub only when you press it.

## Connect

1. One person clicks Create invite and sends the code. Paste it inside a code block in Discord (between three backticks) so the chat app does not change any characters.
2. The other pastes it under Join a session, clicks Create reply and sends the reply code back the same way.
3. Compare the safety number over voice, then confirm.

The full two-person test is in `05-verify/output/00-live-test-runbook.md`.

## Publish a new build

1. Commit the changes under `03-build/src/` and `03-build/build-v3.mjs`.
2. Run `node 03-build/build-v3.mjs`. The output must not report a `+dirty` commit.
3. Run `node --test 03-build/src/crypto.test.mjs 03-build/src/update.test.mjs`.
4. Commit `ephemeral-chat-v3.html` and `latest.json` together, then push to `main`.

Design notes and limits: [`docs/AUTO-UPDATE-ARCHITECTURE.md`](docs/AUTO-UPDATE-ARCHITECTURE.md).
