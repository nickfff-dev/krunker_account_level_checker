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

## Full Script

```javascript
const puppeteer = require('puppeteer');
const fs = require('fs');

const USERNAME = (process.env.KRUNKER_USER || '').trim();
const PASSWORD = (process.env.KRUNKER_PASS || '').trim();

if (!USERNAME || !PASSWORD) {
  console.error('Set KRUNKER_USER and KRUNKER_PASS environment variables');
  process.exit(1);
}

// Dismiss OneTrust cookie popup via localStorage — avoids downloading the 425KB banner SDK
async function acceptCookiePopup(page) {
  try {
    await page.evaluate(() => {
      localStorage.setItem('OptanonAlertBoxClosed', new Date().toISOString());
      localStorage.setItem(
        'OptanonConsent',
        'isGpcEnabled=0&datestamp=' + new Date().toISOString() +
        '&version=202310.1.0&isIABGlobal=false&hosts=&consentId=x' +
        '&interactionCount=1&landingPath=NotLandingPage' +
        '&groups=C0001%3A1%2CC0002%3A1%2CC0003%3A1%2CC0004%3A1' +
        '&geolocation=KE%3B30&AwaitingReconsent=false'
      );
    });
    await page.evaluate(() => {
      const banner = document.getElementById('onetrust-banner-sdk');
      if (banner) banner.remove();
      const overlay = document.getElementById('onetrust-pc-sdk');
      if (overlay) overlay.remove();
    });
  } catch (e) {}
}

(async () => {
  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage'],
  });

  const page = await browser.newPage();
  await page.setRequestInterception(true);

  let bytes = 0;

  page.on('request', async (req) => {
    const type = req.resourceType();
    const url = req.url();

    // Intercept skins — page requires a response to render UI, but we don't need the data
    // Real response is 173KB compressed; fake empty JSON costs ~2 bytes
    if (url.includes('gapi.svc.krunker.io/data/skins')) {
      return req.respond({
        status: 200,
        contentType: 'application/json',
        body: '{}',
      });
    }

    const blockedTypes = ['image', 'media', 'font', 'stylesheet'];
    const blockedPatterns = [
      // Analytics & ads
      'google-analytics', 'googletagmanager', 'doubleclick',
      'googleadservices', 'adtrafficquality.google',
      'pagead2.googlesyndication.com',

      // Social & tracking
      'sentry', 'facebook', 'gstatic', 'fontawesome', 'googleapis',
      'twitch', 'discord', 'youtube',

      // Krunker asset CDNs (not needed for login/profile)
      'assets.krunker.io',
      'user-assets.krunker.io',
      'cdn.krunker.io',
      'cloudflare.com',

      // Krunker API endpoints not needed for level check
      'matchmaker',
      '/social_feed',
      '/leaderboard',
      '/friends',
      '/market',
      '/clans',
      '/news',
      '/challenges',
      '/loadout',
      '/cosmetics',

      // Heavy JS bundles not needed for login/profile
      'frvr-channel-web',   // 157KB — FRVR channel SDK
      'Chart.bundle',       // 205KB — charting library

      // Cookie consent heavy assets (popup handled via localStorage instead)
      'cookie-cdn.cookiepro.com',
      'iab2V2Data.json',
      'otPcCenter.json',
    ];

    if (blockedTypes.includes(type) || blockedPatterns.some(p => url.includes(p))) {
      return req.abort();
    }

    req.continue();
  });

  page.on('response', async (res) => {
    try {
      const headers = res.headers();
      // Measure compressed (real network) bytes, not decompressed in-memory size
      const contentLength = headers['content-length'];
      if (contentLength) {
        bytes += parseInt(contentLength, 10);
      } else {
        const buf = await res.buffer();
        bytes += buf.length;
      }
    } catch (e) {}
  });

  // Step 1: Load social page
  await page.goto('https://krunker.io/social.html', {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });

  await acceptCookiePopup(page);

  // Step 2: Open login modal
  await page.waitForSelector('#profileLogin', { timeout: 30000 });
  await page.click('#profileLogin');

  // Step 3: Switch to username/password login
  await page.waitForSelector('.auth-toggle-btn.svelte-l68grp', { timeout: 15000 });
  await page.click('.auth-toggle-btn.svelte-l68grp');

  // Step 4: Enter credentials
  await page.waitForSelector('#accName', { timeout: 15000 });
  await page.type('#accName', USERNAME);
  await page.type('#accPass', PASSWORD);

  // Step 5: Submit login
  await page.click('.io-button.io-button--accept.svelte-l68grp');

  // Step 6: Wait for login to complete
  await page.waitForSelector('#profileKR', { timeout: 30000 });
  await acceptCookiePopup(page);

  // Step 7: Open profile popup
  await page.click('#profileKR');
  await page.waitForSelector('#profileName', { timeout: 30000 });
  await page.click('#profileName');

  // Step 8: Wait for stats panel and read level
  await page.waitForSelector('#statHolder > div.statTabB0 > div:nth-child(1)', { timeout: 15000 });
  const level = await page.$eval('.pSt strong', el => el.textContent.trim());

  const result = {
    username: USERNAME,
    level: parseInt(level, 10),
    bandwidthUsedBytes: bytes,
    bandwidthUsedKB: parseFloat((bytes / 1024).toFixed(2)),
    checkedAt: new Date().toISOString(),
  };

  fs.writeFileSync('result.json', JSON.stringify(result, null, 2));
  console.log('Done:', result);
  console.log(`Bandwidth: ${(bytes / 1024).toFixed(2)} KB`);

  await browser.close();
})();
```

---

## How It Works

The script uses Puppeteer (a headless Chrome browser) to automate the Krunker login flow. Several optimisations are applied to keep bandwidth low:

**Request blocking** — images, fonts, stylesheets, ads, analytics, CDN assets, and unnecessary API endpoints are all blocked before they download.

**Skins endpoint interception** — Krunker's UI requires a response from `/data/skins` before it renders the interactive login button. Instead of downloading the full 1.1MB payload, the script intercepts this request and returns an empty `{}` JSON instantly. The page renders normally and the login flow proceeds.

**Cookie consent via localStorage** — Rather than downloading the 425KB OneTrust cookie banner SDK, the script writes the consent flags directly to `localStorage`. Krunker's page sees consent already given and skips rendering the banner entirely.

**Accurate bandwidth measurement** — Responses are measured using the `content-length` header (compressed bytes, actual network cost) rather than the decompressed buffer size, which would overcount by 3–6x on Brotli-compressed responses.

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
