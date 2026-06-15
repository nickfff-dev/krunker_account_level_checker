# Krunker Account Level Checker

A Node.js script that logs into a Krunker.io account using a username and password, retrieves the account level, and saves it to a JSON file. Optimised for low bandwidth usage (~1.5–2MB per run on the wire).

---

## Requirements

- Node.js v18 or higher
- npm

---

## Installation

```bash
npm install puppeteer
```

---

## Setup

Create your script file `check.js` with the full code below, then run it by passing your credentials as environment variables.

---

## Usage

**Windows CMD:**
```cmd
set KRUNKER_USER=yourusername && set KRUNKER_PASS=yourpassword && node check.js
```

**Windows PowerShell:**
```powershell
$env:KRUNKER_USER="yourusername"; $env:KRUNKER_PASS="yourpassword"; node check.js
```

**Mac / Linux:**
```bash
KRUNKER_USER=yourusername KRUNKER_PASS=yourpassword node check.js
```

---

## Output

On success the script prints to console and writes `result.json` in the same directory:

```json
{
  "username": "Lesbrian",
  "level": 47,
  "bandwidthUsedBytes": 1850000,
  "bandwidthUsedKB": 1806.64,
  "checkedAt": "2026-06-15T08:34:51.464Z"
}
```

> **Note:** `bandwidthUsedBytes` reflects actual compressed network bytes (what you pay for), not decompressed in-memory size.

---

## How It Works

The script uses Puppeteer (a headless Chrome browser) to automate the Krunker login flow. Several optimisations are applied to keep bandwidth low:

**Request blocking** — images, fonts, stylesheets, ads, analytics, CDN assets, and unnecessary API endpoints are all blocked before they download.

---

## Bandwidth Budget

| What loads | Approx. compressed size |
|---|---|
| Krunker core JS bundles | ~900KB |
| frvr-sdk + disclose-version | ~350KB |
| altcha (captcha verification) | ~50KB |
| Auth/profile API calls | ~100KB |
| Skins endpoint (faked) | ~0KB |
| Cookie banner (via localStorage) | ~0KB |
| **Total** | **~1.4–2MB** |

---

## Troubleshooting

**`KRUNKER_USER is not recognized`** — You're on Windows CMD. Use `set KRUNKER_USER=x && set KRUNKER_PASS=y && node check.js`.

**`Waiting for selector failed` timeout** — Krunker may have updated their page markup. Run with `headless: false` temporarily to watch the browser and identify which step fails.

**`Failed to fetch` on login** — Do not block `altcha` — it handles captcha verification and is required for login to succeed.

**Level shows `1` or wrong value** — The `.pSt strong` selector reads the first stat panel entry. Confirm this is the level field by running with `headless: false` and inspecting the stats panel after login.

---

## Notes

- Credentials are passed via environment variables and never stored by the script.
- `frvr-sdk` and `disclose-version` are required for the login flow — do not block them despite their size.
- The script is designed for a single account check per run. For bulk checking, wrap the core logic in a loop and add a delay between runs to avoid rate limiting (`x-ratelimit-limit: 1000` per 60 seconds per the API headers).
