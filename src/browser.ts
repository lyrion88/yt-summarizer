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

async function dismissOverlays(page: Page): Promise<void> {
  // Wait for page to settle
  await new Promise(r => setTimeout(r, 3000));

  // Try script-based consent dismissal first (works in headless)
  const dismissed = await page.evaluate(() => {
    // Method 1: Find and click consent button via JS
    const buttons = document.querySelectorAll('button');
    const texts = ['accept all', 'alle akzeptieren', 'akzeptieren', 'alle zulassen', 'i agree', 'stimme zu'];
    for (const btn of buttons) {
      const t = (btn.textContent || '').toLowerCase().trim();
      if (texts.some(x => t.includes(x))) {
        (btn as HTMLButtonElement).click();
        return true;
      }
    }
    // Method 2: Try consent form submit
    const form = document.querySelector('form[action*="consent"]');
    if (form) {
      const submit = form.querySelector('button[type="submit"], input[type="submit"]') as HTMLElement;
      if (submit) { submit.click(); return true; }
      (form as HTMLFormElement).submit();
      return true;
    }
    return false;
  });

  if (dismissed) {
    await new Promise(r => setTimeout(r, 2000));
    return;
  }

  // Fallback: Press Escape to dismiss any remaining modal
  try {
    await page.keyboard.press('Escape');
    await new Promise(r => setTimeout(r, 1000));
  } catch { /* ok */ }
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

    // Dismiss any consent/overlay dialogs before extracting
    await dismissOverlays(page);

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
