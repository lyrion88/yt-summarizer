import { chromium } from 'playwright-core';
import type { Browser, Page } from 'playwright-core';

export interface BrowserSession {
  browser: Browser;
  page: Page;
  title: string;
}

// CloakBrowser starts a fresh Chrome instance per connection (takes ~10-15s).
// We retry until it responds — 502 is normal while Chrome is starting up.
async function connectWithRetry(cdpUrl: string, maxAttempts = 8, delayMs = 3000): Promise<Browser> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await chromium.connectOverCDP(cdpUrl);
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) await new Promise(r => setTimeout(r, delayMs));
    }
  }
  throw lastError;
}

export async function openYouTubeVideo(
  url: string,
  cdpUrl = 'http://localhost:9222'
): Promise<BrowserSession> {
  const browser = await connectWithRetry(cdpUrl);
  const page = await browser.newPage();

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });

    // Wait for the video player to confirm the page loaded correctly
    await page.waitForSelector('#movie_player, ytd-player', { timeout: 15_000 });

    const title = await page.evaluate(() => {
      const og = document.querySelector<HTMLMetaElement>('meta[property="og:title"]');
      return og?.content ?? document.title.replace(/ - YouTube$/, '').trim();
    });

    return { browser, page, title };
  } catch (err) {
    await browser.close();
    throw err;
  }
}
