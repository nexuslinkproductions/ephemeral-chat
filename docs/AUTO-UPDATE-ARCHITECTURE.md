# Auto-update architecture

Problem: a saved copy of a single-file app never changes by itself, so people stay on old screens and old features.

## Comparison

| Option | State | When it talks to the network | What the hash or signature proves | Main limit |
|---|---|---|---|---|
| (a) Launcher sync on start | Built | Every start, unless `EPHEMERAL_OFFLINE=1` | The file arrived intact and matches the manifest at that commit | Trusts whoever can push to `main` |
| (b) In-app Check for Updates | Built | Only on click | Same as (a), checked in the browser before saving | The person must press it and open the new file |
| (c) Hosted PWA with SRI hash badge | Not built | Every visit (service worker can cache) | Little for a single HTML page, see below | The host can change what you run at any visit |
| (d) Tauri app with signed updater | Not built | At start or on demand | The build was signed with the owner's offline key | Installers, per-platform signing and release work |

## Shared release data

`03-build/build-v3.mjs` writes two files:

    ephemeral-chat-v3.html   the app, with version and source commit embedded
    latest.json              {"version", "commit", "sha256"} for that exact file

`commit` is the last commit that changed `03-build/src` (tests excluded) or the build script. A committed build cannot contain the SHA of the commit that ships it, so comparing the app's commit with the head of `main` would report an update forever. Both clients therefore:

1. Read the head SHA from `api.github.com/repos/nexuslinkproductions/ephemeral-chat/commits/main`.
2. Read `latest.json` at that exact SHA from `raw.githubusercontent.com`.
3. Fetch the HTML from the same SHA only if needed, and compare its sha256.

Pinning both reads to one SHA means the manifest and the file cannot come from different commits.

## (a) Launcher sync on start

`scripts/launch-and-update.sh` (Linux, MacOS) and `scripts/launch-and-update.ps1` (Windows).

- 2 second limit on the SHA check and on the manifest, 20 seconds on the file.
- Downloads to a temporary file next to the target, checks sha256, then swaps it in one step.
- Any failure keeps the copy on disk. With no copy on disk it stops with a message.
- Replaces the HTML only. It never updates its own code, so a bad release reaches the browser sandbox and not the shell. Rerunning the installer is the deliberate step that updates the launcher.
- It does not re-hash the cached copy when offline. Someone who can edit that file can also edit the launcher.

## (b) In-app Check for Updates

Menu, Updates. Nothing runs before the click: no timer, no request on load. The requests carry no cookies, no referrer and no session data. GitHub still sees the IP address, and the button says so.

If a newer build exists, the app shows its commit, a button that downloads and verifies the file, and the launcher command to copy. The download happens inside the page because GitHub serves raw HTML as plain text, so an ordinary link would only show the source.

Keys and messages are untouched: the updater has no access path to session state and stores nothing.

GitHub allows 60 unauthenticated API requests per hour per IP address. Past that, the app reports an error and the launcher opens the cached copy. Both depend on the repository staying public.

## (c) Hosted PWA with SRI hash badge

Serve the file over HTTPS, add a service worker and show the build hash in the UI. Updates become automatic.

It is weaker for this app. Subresource Integrity covers scripts and styles that a page loads, not the page itself. A badge drawn by the page is drawn by whoever served the page, so a hostile host can print any hash. Every visit trusts the host again, which is the opposite of a file you keep and can hash yourself. If built, publish the hash somewhere else and let people compare it out of band.

## (d) Tauri signed updater

A small desktop shell whose updater verifies a signature made with a private key kept off GitHub and off CI. This is the option that still holds when the GitHub account or repository is taken over. It costs installers, platform code signing (Apple notarization on MacOS, Authenticode on Windows) and a release process.

## Known limit and next step

The sha256 and the file come from the same repository. That catches truncation, corruption and mixed versions. It does not catch a malicious push: anyone who can write to `main` can publish a file and a matching hash, and every launcher will take it at next start. Before auto-update the installer pinned one hash at install time, so this is a wider trust than before.

Cheapest fix before (d): sign `latest.json` with an offline key and verify it in both launchers and in the app (Ed25519 is available in WebCrypto in current Chromium). Until then, protect `main` and require two-factor authentication on every account with write access.
