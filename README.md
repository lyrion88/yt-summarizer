# yt-summarizer

An [Openclaw](https://openclaw.ai) plugin that opens YouTube videos via **CloakBrowser** (stealth Chromium), extracts the transcript (YouTube subtitles first, Whisper as fallback), and returns the full text for a structured German summary.

## What it does

1. Connects to a running CloakBrowser instance over CDP
2. Navigates to the YouTube URL in a stealth Chromium session
3. Extracts the transcript — two strategies in order:
   - **youtube-json** — parses `ytInitialData` directly (fast, no extra clicks)
   - **youtube-dom** — clicks the transcript panel in the UI (fallback)
4. If no subtitles exist, downloads audio via `yt-dlp` and transcribes with Whisper (local server or OpenAI API)
5. Returns the title + transcript; Openclaw's LLM produces the German summary

### Example output (after Openclaw summarizes)

```
**Hauptthema**: …
**Kernaussagen**:
- …
**Fazit**: …
```

## Requirements

| Dependency | Purpose |
|---|---|
| [Openclaw](https://openclaw.ai) ≥ 2026.1.0 | Plugin host |
| [CloakBrowser](https://github.com/CloakHQ/CloakBrowser) | Stealth Chromium CDP server |
| [yt-dlp](https://github.com/yt-dlp/yt-dlp) | Audio download (Whisper fallback only) |
| Local Whisper server **or** OpenAI API key | Transcription fallback only |

### Local Whisper server (recommended — no API key needed)

```bash
docker run -d -p 8000:8000 fedirz/faster-whisper-server:latest-cpu
```

### Residential Proxy (recommended for datacenter servers)

**TL;DR:** YouTube blocks datacenter IPs (Hetzner, AWS, etc.) for many videos — not based on bot detection, but on video content type and request volume. CloakBrowser passes all stealth tests (56/56 bot.sannysoft.com), yet YouTube still shows "Sign in to confirm you're not a bot".

**Why:** YouTube applies different restrictions per video. Mainstream music videos (e.g. Rick Astley) work fine on datacenter IPs. Tech, news, and niche content requires either a residential proxy or a logged-in Google account.

**Solution:** Either run CloakBrowser through a residential proxy, or log into a Google account once via VNC/noVNC and persist the profile.

LightningProxies example:
```bash
# Generate session, then pass --proxy-server to cloakserve:
cloakserve --proxy-server="socks5://Bv5PTEjB97_...:9bd37spoda@resident.lightningproxies.net:1080"
```

## Installation

### 1. Install the plugin in Openclaw

Add to your Openclaw config (e.g. `~/.openclaw/config.json`):

```json
{
  "plugins": {
    "enabled": true,
    "load": {
      "paths": ["/path/to/yt-summarizer"]
    },
    "entries": {
      "youtube-summarizer": {
        "enabled": true,
        "config": {
          "cloakBrowserUrl": "http://localhost:9222",
          "whisperUrl": "http://localhost:8000",
          "proxy": "socks5://user:pass@resident.proxy:1080"
        }
      }
    }
  }
}
```

To use OpenAI Whisper instead of a local server, replace `whisperUrl` with `openaiApiKey`:

```json
"config": {
  "cloakBrowserUrl": "http://localhost:9222",
  "openaiApiKey": "sk-…",
  "proxy": "socks5://user:pass@resident.proxy:1080"
}
```

### 2. Enable the optional tool

The `youtube_summarize` tool is optional (opt-in). Enable it:

```json
{
  "tools": {
    "allow": ["youtube_summarize"]
  }
}
```

### 3. Start CloakBrowser

```bash
# Without proxy (datacenter IP — some videos will be blocked):
cloakbrowser --cdp-port 9222

# With residential proxy (recommended — all videos work):
cloakbrowser --cdp-port 9222 --proxy-server="socks5://user:pass@proxy:1080"

# Docker (as used in our setup):
docker run -d --name yt-cloakbrowser \
  -p 9222:9222 \
  -v /profiles/yt-transcriber:/profile \
  --shm-size 2gb --security-opt seccomp:unconfined \
  cloakhq/cloakbrowser \
  cloakserve --headless=false --no-sandbox --user-data-dir=/profile --lang=de \
  --proxy-server="socks5://user:pass@resident.lightningproxies.net:1080"
```

Verify stealth (should be 56/56 on bot.sannysoft.com):
```bash
docker exec yt-cloakbrowser cloaktest
```

## Usage

Once the plugin is loaded and the tool is enabled, ask Openclaw:

```
Summarize https://www.youtube.com/watch?v=dQw4w9WgXcQ
```

or call the tool directly:

```
youtube_summarize("https://www.youtube.com/watch?v=dQw4w9WgXcQ")
```

## Configuration reference

| Field | Type | Default | Description |
|---|---|---|---|
| `cloakBrowserUrl` | string | `http://localhost:9222` | CDP URL of the CloakBrowser instance |
| `whisperUrl` | string | — | URL of a local Whisper server (OpenAI-compatible) |
| `openaiApiKey` | string | — | OpenAI API key (used only when `whisperUrl` is not set) |
| `proxy` | string | — | SOCKS5 proxy for yt-dlp downloads (bypasses YouTube IP blocks) |

`whisperUrl` takes precedence over `openaiApiKey`. If neither is set and the video has no subtitles, the tool returns an error.

## Building from source

```bash
npm install
npm run build   # compiles TypeScript → dist/
```

The built plugin is in `dist/`. The `openclaw.plugin.json` manifest at the project root is read by Openclaw at load time.

### Docker

```bash
docker build -t yt-summarizer .
```

## How transcript extraction works

```
YouTube page loaded
        │
        ▼
  ytInitialData present?
  ┌─────┴──────┐
  Yes          No
  │            │
  Parse JSON   Open transcript panel via DOM
  (fast)       (UI interaction fallback)
        │
        ▼
  Transcript found?
  ┌─────┴──────┐
  Yes          No
  │            │
  Return text  yt-dlp download audio
               ↓
               Whisper transcription
               (local server or OpenAI API)
```

## Troubleshooting

### "Sign in to confirm you're not a bot"

This is YouTube's IP-based gate, **not** a bot-detection failure. CloakBrowser passes all stealth tests. The issue is your server's IP reputation.

**Fix options:**
1. **Residential proxy** (quickest): Pass `--proxy-server` to `cloakserve` and add `proxy` to plugin config
2. **Google login** (permanent): Open VNC/noVNC, log into YouTube once, cookies persist in `--user-data-dir`

### yt-dlp "Sign in to confirm" error

yt-dlp makes direct requests — those also get blocked. Pass the `proxy` config field to route yt-dlp through the same residential proxy.

### CloakBrowser not passing stealth tests

Run `docker exec <container> cloaktest`. If results are below 50/56 on bot.sannysoft.com, the stealth binary may need updating: `docker pull cloakhq/cloakbrowser`.

## License

MIT
