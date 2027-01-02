---
title: "Preview-Only Encrypted File Sharing & Anti-Screenshot Private Chat Room | Ephemeral Chat"
description: "Preview-only encrypted file sharing and anti-screenshot private chat room in browser RAM. Share view-only images, videos, PDFs, and docs with 1x sender download approval and host room rules."
url: "https://ephemeral.nexuslink.gg/preview-only-vault/"
canonical: "https://ephemeral.nexuslink.gg/preview-only-vault/"
language: "en"
datePublished: "2026-12-30"
dateModified: "2027-01-02"
---

# Preview-Only Encrypted File Sharing & Anti-Screenshot Private Chat Room

Ephemeral Chat v3.7.1 keeps every shared image, video, voice note, PDF, and document strictly view-only inside volatile browser RAM until the sender grants explicit one-time download permission. Screenshot protection activates solely inside active encrypted rooms and never touches the public website or setup lobby.

- [Launch Protected Room](https://ephemeral.nexuslink.gg/app)
- [Home Overview](https://ephemeral.nexuslink.gg/)
- [X25519 Security Architecture](https://ephemeral.nexuslink.gg/security/)
- [Burn-After-Reading Guide](https://ephemeral.nexuslink.gg/burn-after-reading/)

## Four Controls Built Into Every v3.7.1 Private Room

1. **Watermarked Canvas & Protected Viewers**: Photos draw onto a watermarked `<canvas>` carrying the short room fingerprint (zero draggable `<img src="blob:">`), videos hide download and Picture-in-Picture controls, text/Markdown/JSON/code opens non-selectable in RAM, and PDFs open in a sandboxed preview frame.
2. **Encrypted 1x Download Permission Gate**: Recipients tap **Request Download** (`dl-req`). Senders see an inline prompt with **Allow Once**, **Deny**, and **Revoke**. Once downloaded, the transient blob URL revokes immediately and the sender receives a `dl-used` confirmation line.
3. **Room-Scoped Auto-Blur Anti-Screenshot Shield**: Engages only while inside a live room (`phase === 'live'`). Window blur, tab switch, or capture keys (`PrintScreen`, `Cmd+Shift+3/4/5/6`, `Win+Shift+S`, `Ctrl/Cmd+P`, `Ctrl/Cmd+S`) snap the auto-blur 0ms obsidian privacy curtain, pause media, block printing, and alert the peer when enabled. Honest browser limits are documented directly inside the Room Shield modal.
4. **Pre-Launch Host Room Privacy Rules**: Before creating a link, the host configures preview-only files, screenshot shield alerts, default auto-burn timer, and an optional 160-character room note. Invited peers gently review the rules and tap **Agree & Enter Room** or **Decline & Leave**.

## Preview-Only File Vault Matrix

| Media / File Type | Default Preview-Only Handling | Download & Wipe Behavior |
|---|---|---|
| Images (PNG, JPG, WebP, GIF, AVIF) | EXIF stripped + watermarked `<canvas>` zoom viewer | Zero `<img src="blob:">`, drag/right-click blocked, 1x export only on approval |
| Videos (MP4, WebM, MOV, OGG) | Inline + modal player with `nodownload` & no PiP | Auto-paused on curtain engage; blob revoked on burn |
| Voice Notes & Audio | Protected audio player (no Save link by default) | Requires 1x sender approval; RAM zeroed on TTL or burn |
| Text, Markdown, JSON, CSV, Code, SVG | Non-selectable plain-text preview (never executed as HTML) | 500 KB safe viewer slice in RAM; 1x export only if approved |
| PDF Documents | Sandboxed preview frame with watermark overlay | Mobile fallback prompts Request Download when browser blocks inline PDFs |
| Archives & Binary Files | Protected metadata card (name, MIME, exact byte size) | Locked until sender clicks Allow Once; audited on use |

## Publisher & Ecosystem

- [Nexus Link Engineering](https://nexuslink.gg/)
- [Ephemeral Chat Case Study](https://nexuslink.gg/projects/ephemeral-chat/)
- [Malta Kings Malta & Gozo Guide](https://www.maltakings.com/)
- [Ephemeral Chat on GitHub](https://github.com/nexuslinkproductions/ephemeral-chat)
- [ToolTicker AI Power Index](https://toolticker.tools/)
