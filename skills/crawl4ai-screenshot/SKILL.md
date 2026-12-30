---
name: crawl4ai-screenshot
description: |
  Captures headless Chromium PNG screenshots of live web pages, local dev servers, or raw HTML files
  through a remote Crawl4AI service so headless agent sessions without a local browser can visually
  inspect rendered UIs. Use when you need to take a screenshot, verify UI layout or styling changes,
  inspect desktop and mobile viewports, audit a live page visually, or render an HTML mockup.
license: MIT
metadata:
  author: fagerbergj
  author_url: https://github.com/fagerbergj
  repository: https://github.com/fagerbergj/dotagents
  version: "1.0"
---

# Crawl4AI Screenshot

Captures real Playwright/Chromium PNG screenshots via a remote Crawl4AI instance (`POST /crawl`) and saves them locally so a headless agent can inspect them with its image-reading tool (`read_file`). This skill handles rendering and capturing screenshots; it does not cover scraping page text or designing UIs.

## When to Use

- Visually verifying frontend or CSS changes in a headless session with no local browser installed.
- Auditing a live internal or public web UI at desktop (`1280x900`) and mobile (`390x844`) viewports.
- Rendering a standalone HTML file or UI mockup to inspect spacing, hierarchy, contrast, or overflow before delivering.
- Checking whether a client-side SPA hydrated properly instead of rendering a blank screen or error state.

## When NOT to Use

- Fetching article text or documentation as Markdown — use web fetch or search tools instead.
- Running interactive browser flows (clicking through multi-step forms, filling inputs, managing login sessions) — Crawl4AI `/crawl` is a single-shot render-and-capture call, not a persistent browser automation session.
- Taking screenshots when a local browser tool is already attached to the current session.

## Step-by-Step Procedure

- [ ] Step 1: Confirm `CRAWL4AI_URL` and `CRAWL4AI_API_TOKEN` are available via environment variables or `~/.config/crawl4ai/env` (never print token values to stdout).
- [ ] Step 2: Decide what target Crawl4AI can reach:
  - **Live URL** (`--url`): must be reachable from the Crawl4AI container itself. For a local dev server on the current host, bind it to the host's reachable LAN/tailnet IP (`--host 0.0.0.0` or tailnet IP) rather than `127.0.0.1`, and pass that IP in `--url`.
  - **Local HTML** (`--html`): pass a file path or `-` for stdin; the script sends it inline via Crawl4AI's `raw:` scheme, so no HTTP server is needed.
- [ ] Step 3: Run `scripts/screenshot.mjs` to capture the PNG:

```bash
# Desktop screenshot of a live URL (waits for SPA root to render)
node ~/.agents/skills/crawl4ai-screenshot/scripts/screenshot.mjs \
  --url "http://quack-v1:8080/" \
  --viewport desktop \
  --wait 1 \
  --out /tmp/ui-desktop.png

# Mobile screenshot of the same page
node ~/.agents/skills/crawl4ai-screenshot/scripts/screenshot.mjs \
  --url "http://quack-v1:8080/" \
  --viewport mobile \
  --wait 1 \
  --out /tmp/ui-mobile.png

# Standalone HTML file
node ~/.agents/skills/crawl4ai-screenshot/scripts/screenshot.mjs \
  --html /tmp/mockup.html \
  --viewport 1280x900 \
  --out /tmp/mockup.png
```

- [ ] Step 4: Inspect the saved PNG with your image-reading tool (`read_file` on the printed `path`). Check layout hierarchy, clipping, overlap, contrast, and empty/loading states — never trust the HTTP 200 alone.
- [ ] Step 5: If the capture caught a loading spinner or partial hydration, re-run with `--wait <seconds>` (e.g. `1.5`–`3`) or `--wait-for "<css-selector>"`, and inspect again.

## Gotchas

- **Use `POST /crawl`, never `/screenshot`, for `raw:` HTML:** Crawl4AI >=0.9.7 rejects `raw:` URLs on `/screenshot` (`allow_raw=False`), whereas `POST /crawl` accepts `raw:<html>` and custom viewports with `text_mode: false` and `screenshot: true`. `scripts/screenshot.mjs` already uses `/crawl`.
- **`CRAWL4AI_API_TOKEN` controls listening bind in Crawl4AI >=0.9.7:** Without `CRAWL4AI_API_TOKEN` set in the container environment, Crawl4AI binds loopback-only (`127.0.0.1:11235`) and refuses remote connections with `ECONNREFUSED`.
- **Internal/tailnet URLs need `CRAWL4AI_ALLOW_INTERNAL_URLS=true` on the container:** Without it, Crawl4AI >=0.9.7 returns `HTTP 400 URL blocked (SSRF protection)` for private/tailnet IPs and Docker service hostnames (only `raw:` HTML and public URLs work). Keep the service off public ingress and Bearer-token gated when enabled.
- **URLs resolve from inside the Crawl4AI container, not your shell:** `http://localhost:5173` points to Crawl4AI itself, not your dev machine. Use a Docker service hostname on a shared network (e.g. `http://quack-v1:8080`), a host tailnet IP (e.g. `http://100.64.0.1:5173` with Vite `--host`), or `--html`.
- **Full-page height vs viewport height:** Crawl4AI captures the full rendered page height at the requested `viewport_width` (so a `1280x900` viewport can yield a `1280x2400` PNG on long pages). That is expected — check `width` and `height` in the JSON output.
- **Auth-gated routes:** Pass `--header "Name: Value"` if the target needs custom headers, or capture an internal/tailnet listener URL that does not sit behind interactive SSO redirects.
- **Never echo `~/.config/crawl4ai/env` or `CRAWL4AI_API_TOKEN`:** Let `scripts/screenshot.mjs` read the config file directly so secrets stay out of logs and transcripts.

## Validation Loop

1. Run `scripts/screenshot.mjs`; confirm exit code `0` and JSON output with `path`, `bytes > 0`, and non-zero `width`/`height` (the script validates PNG magic bytes and reads dimensions from the PNG IHDR header).
2. Open the saved PNG with `read_file` and verify the actual rendered pixels (not an error page, SSO login redirect, blank canvas, or stuck spinner).
3. If the image shows a problem in the UI or capture timing, fix it and re-capture until both desktop and mobile renders look right.

## Resources

- Run `scripts/screenshot.mjs` (`--help` for all flags) whenever capturing a URL or HTML screenshot via Crawl4AI.
