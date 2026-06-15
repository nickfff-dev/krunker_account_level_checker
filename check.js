const puppeteer = require('puppeteer');
const fs = require('fs');

const USERNAME = (process.env.KRUNKER_USER || '').trim();
const PASSWORD = (process.env.KRUNKER_PASS || '').trim();

if (!USERNAME || !PASSWORD) {
  console.error('Set KRUNKER_USER and KRUNKER_PASS environment variables');
  process.exit(1);
}

async function acceptCookiePopup(page) {
  try {
    await page.waitForSelector('#onetrust-accept-btn-handler', { timeout: 8000 });
    await page.click('#onetrust-accept-btn-handler');
    // Wait for banner to fully disappear from DOM
    await page.waitForSelector('#onetrust-banner-sdk', { hidden: true, timeout: 8000 }).catch(() => {});
    await new Promise(r => setTimeout(r, 500)); // extra buffer for animation
  } catch (e) {
    // Popup didn't appear, continue
  }
}

(async () => {
  const browser = await puppeteer.launch({
    headless: false,
    args: ['--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage'],
  });

  const page = await browser.newPage();
  await page.setRequestInterception(true);

  let bytes = 0;

  page.on('request', (req) => {
    const type = req.resourceType();
    const url = req.url();

    const blockedTypes = ['image', 'media', 'font', 'stylesheet'];
    const blockedPatterns = [
      'google-analytics', 'googletagmanager', 'doubleclick',
      'sentry', 'facebook', 'gstatic', 'fontawesome','googleapis',
	
     'googleadservices', 'cloudflare.com', 'adtrafficquality.google', 'assets.krunker.io',
'user-assets.krunker.io',
      'matchmaker',
      '/social_feed',
      '/leaderboard',
      '/friends',
	    'pagead2.googlesyndication.com',
      '/market',
      'twitch',
      'discord',
      'youtube',
	       '/clans',
	          '/news',
	          '/challenges',
	          '/loadout',
	          '/cosmetics',

	          // Krunker JS bundles safe to block
	    'frvr-channel-web',   // 157KB 45 FRVR channel, not needed
	//    'frvr-sdk',           // 220KB 45 FRVR SDK, not needed
	 //   'disclose-version',   // 231KB 45 version script, not needed
	    'Chart.bundle',       // 205KB 45 charting library, not needed
	 
	    // CookiePro heavy assets (keep otBannerSdk.js but block the rest)
	    'iab2V2Data.json',    // 684KB 45 IAB vendor list, not needed
	   'otPcCenter.json',    // 61KB 45 cookie center UI, not needed
	    'cdn.krunker.io',
    ];

    if (blockedTypes.includes(type) || blockedPatterns.some(p => url.includes(p))) {
      return req.abort();
    }

    req.continue();
  });

  page.on('response', async (res) => {
    try {
      const headers = res.headers();
      // Use content-length (compressed, actual network cost) if available
      const contentLength = headers['content-length'];
      if (contentLength) {
        bytes += parseInt(contentLength, 10);
      } else {
        // Fall back to buffer size only if no content-length header
        const buf = await res.buffer();
        bytes += buf.length;
      }
      // Log actual network cost
      const size = contentLength ? parseInt(contentLength, 10) : 0;
      if (size > 50000) {
        console.log(`${(size / 1024).toFixed(1)}KB (compressed) | ${res.url().slice(0, 120)}`);
      }
    } catch (e) {}
  });

  // Step 1: Go to social page
  await page.goto('https://krunker.io/social.html', {
    waitUntil: 'domcontentloaded',
    timeout: 60000
  });

  // Handle popup on page load
  await acceptCookiePopup(page);

  // Step 2: Click the login modal button
  await page.waitForSelector('#profileLogin', { timeout: 30000 });
  await page.click('#profileLogin');

  // Step 3: Click "use username instead"
  await page.waitForSelector('.auth-toggle-btn.svelte-l68grp', { timeout: 15000 });
  await page.click('.auth-toggle-btn.svelte-l68grp');

  // Step 4: Fill credentials
  await page.waitForSelector('#accName', { timeout: 15000 });
  await page.type('#accName', USERNAME);
  await page.type('#accPass', PASSWORD);

  // Step 5: Click login
  await page.click('.io-button.io-button--accept.svelte-l68grp');

  // Step 6: Wait for login to complete
  await page.waitForSelector('#profileKR', { timeout: 30000 });

  // Handle popup that appears post-login BEFORE touching anything
  await acceptCookiePopup(page);

  // Step 7: Read KR value
  const profileKR = await page.$eval('#profileKR', el => el.textContent.trim());
  console.log(profileKR);

  // Step 8: Now safe to click — overlay is fully gone
  await page.click('#profileKR');

  // Step 9: Wait for profile name and click
  await page.waitForSelector('#profileName', { timeout: 30000 });
  await page.click('#profileName');

  // Step 10: Wait for stats panel
  await page.waitForSelector('#statHolder > div.statTabB0 > div:nth-child(1)', { timeout: 15000 });

  // Step 11: Get level
  const level = await page.$eval('.pSt strong', el => el.textContent.trim());

  const result = {
    username: USERNAME,
    level: parseInt(level, 10),
    bandwidthUsedBytes: bytes,
    bandwidthUsedKB: parseFloat((bytes / 1024).toFixed(2)),
    checkedAt: new Date().toISOString()
  };

  fs.writeFileSync('result.json', JSON.stringify(result, null, 2));
  console.log('Done:', result);
  console.log(`Bandwidth: ${(bytes / 1024).toFixed(2)} KB`);

  await browser.close();
})();
