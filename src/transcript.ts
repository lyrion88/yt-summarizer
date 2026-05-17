import type { Page } from 'playwright-core';

export interface TranscriptResult {
  text: string;
  method: 'youtube-json' | 'youtube-dom';
}

// Shape of the relevant portion of YouTube's embedded ytInitialData
interface YtSegment {
  transcriptSegmentRenderer?: {
    snippet: { runs: Array<{ text: string }> };
  };
}

interface YtInitialData {
  engagementPanels?: Array<{
    engagementPanelSectionListRenderer?: {
      panelIdentifier?: string;
      content?: {
        transcriptRenderer?: {
          content?: {
            transcriptSearchPanelRenderer?: {
              body?: {
                transcriptSegmentListRenderer?: {
                  initialSegments?: YtSegment[];
                };
              };
            };
          };
        };
      };
    };
  }>;
}

export async function extractTranscript(page: Page): Promise<TranscriptResult | null> {
  // Fastest path: parse the JSON already embedded in the page
  const fromJson = await extractFromYtInitialData(page);
  if (fromJson) return fromJson;

  // Fallback: interact with the transcript UI panel
  return extractViaDom(page);
}

async function extractFromYtInitialData(page: Page): Promise<TranscriptResult | null> {
  try {
    // Access the global directly — more reliable than regex-parsing the script tag
    const data = await page.evaluate(
      (): YtInitialData | null =>
        (window as unknown as { ytInitialData?: YtInitialData }).ytInitialData ?? null
    );

    if (!data) return null;
    const panels = data.engagementPanels ?? [];

    for (const panel of panels) {
      const renderer = panel.engagementPanelSectionListRenderer;
      if (!renderer?.panelIdentifier?.includes('transcript')) continue;

      const segments =
        renderer.content?.transcriptRenderer?.content
          ?.transcriptSearchPanelRenderer?.body
          ?.transcriptSegmentListRenderer?.initialSegments ?? [];

      const lines = segments
        .map((s) => s.transcriptSegmentRenderer?.snippet.runs.map((r) => r.text).join('') ?? '')
        .filter(Boolean);

      if (lines.length > 0) {
        return { text: lines.join(' '), method: 'youtube-json' };
      }
    }

    return null;
  } catch {
    return null;
  }
}

async function extractViaDom(page: Page): Promise<TranscriptResult | null> {
  try {
    // Open the "…" (more actions) menu below the video description
    const moreBtn = page.locator('ytd-video-description-transcript-section-renderer button').first();
    const moreBtnAlt = page.locator('#above-the-fold ytd-menu-renderer button').first();

    const btn = (await moreBtn.count()) > 0 ? moreBtn : moreBtnAlt;
    await btn.click({ timeout: 5_000 });

    // Look for "Show transcript" / "Transkript anzeigen"
    const transcriptOption = page
      .locator('ytd-menu-service-item-renderer, tp-yt-paper-item')
      .filter({ hasText: /transcript|transkript/i })
      .first();

    if ((await transcriptOption.count()) === 0) return null;
    await transcriptOption.click({ timeout: 5_000 });

    // Wait for the transcript panel to render
    await page.waitForSelector('ytd-transcript-renderer', { timeout: 8_000 });

    const lines = await page.evaluate((): string[] => {
      const segments = document.querySelectorAll('ytd-transcript-segment-renderer');
      return Array.from(segments)
        .map((el) => el.querySelector('yt-formatted-string')?.textContent?.trim() ?? '')
        .filter(Boolean);
    });

    if (lines.length === 0) return null;
    return { text: lines.join(' '), method: 'youtube-dom' };
  } catch {
    return null;
  }
}
