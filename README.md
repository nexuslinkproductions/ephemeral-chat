# Ephemeral Chat

The app is one file: [`03-build/output/ephemeral-chat-v2.html`](03-build/output/ephemeral-chat-v2.html). No install, no server. Both people must open this file in a Chromium browser (Chrome, Edge, Brave, Chromium). Codes from it start with `E2.1.`.

`input/ephemeral-chat-v1.html` is the old V1. It cannot connect to V2: V2 answers its codes with "That is not a V2 code", and V1 fails on V2 codes with an `atob` error.

## Get it and open it

Windows (PowerShell), installs the app with its icon on the desktop and in the Start menu, checks the hash and opens it:

```powershell
irm https://raw.githubusercontent.com/nexuslinkproductions/ephemeral-chat/main/03-build/output/icon/install-windows.ps1 | iex
```

Run it again whenever the app is updated.

MacOS and Linux:

```sh
curl -fsSL -o ephemeral-chat-v2.html https://raw.githubusercontent.com/nexuslinkproductions/ephemeral-chat/main/03-build/output/ephemeral-chat-v2.html
sha256sum ephemeral-chat-v2.html   # MacOS: shasum -a 256 ephemeral-chat-v2.html
```

The hash must be `2092e0e9e8e3418ba167e22b99623094e0f5d05ea876014874be1e3c4b53b87b` (Windows prints it in capitals). On Linux, `03-build/output/icon/install-linux.sh` adds an app launcher with the icon.

## Connect

1. One person clicks Create invite and sends the code. Paste it inside a code block in Discord (between three backticks) so the chat app does not change any characters.
2. The other pastes it under Join a session, clicks Create reply and sends the reply code back the same way.
3. Compare the safety number over voice, then confirm.

The full two-person test is in `05-verify/output/00-live-test-runbook.md`.
