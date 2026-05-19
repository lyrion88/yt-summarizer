import { definePluginEntry, type OpenClawPluginApi } from 'openclaw/plugin-sdk/plugin-entry';
import { openYouTubeVideo } from './browser.js';
import { extractTranscript } from './transcript.js';
import { transcribeWithWhisper } from './whisper.js';

// Type stubs are in src/openclaw.d.ts — replace the import above with the
// official package once "@openclaw/plugin-sdk" is published to npm.

interface PluginConfig {
  cloakBrowserUrl?: string;
  // Local Whisper server (faster-whisper-server via Docker) — preferred, no API key needed
  whisperUrl?: string;
  // OpenAI hosted Whisper — fallback when no whisperUrl is set
  openaiApiKey?: string;
  // SOCKS5 proxy for yt-dlp downloads (to avoid YouTube IP blocks on datacenter IPs)
  proxy?: string;
}

export default definePluginEntry({
  id: 'youtube-summarizer',
  name: 'YouTube Summarizer',
  description:
    'Öffnet YouTube-Videos via CloakBrowser (Stealth-Chromium), transkribiert sie und erstellt deutsche Zusammenfassungen',

  register(api: OpenClawPluginApi) {
    const config = api.pluginConfig as PluginConfig;

    api.registerTool(
      {
        name: 'youtube_summarize',
        description: [
          'Öffnet ein YouTube-Video via CloakBrowser (Stealth-Chromium) und extrahiert das Transkript',
          '(YouTube-Untertitel bevorzugt, Whisper als Fallback). Gibt Videotitel und vollständiges Transkript zurück.',
          'Fasse das Ergebnis danach auf Deutsch zusammen:',
          '- **Hauptthema**: 1 Satz zum Kerninhalt',
          '- **Kernaussagen**: 3–7 Bulletpoints',
          '- **Fazit**: 2–3 Sätze',
          'Maximal 400 Wörter, keine Einleitung wie „In diesem Video…".',
        ].join(' '),
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['url'],
          properties: {
            url: {
              type: 'string',
              description:
                'YouTube-Video-URL (z. B. https://www.youtube.com/watch?v=dQw4w9WgXcQ)',
            },
          },
        },

        async execute(_id, params) {
          const { url } = params as { url: string };
          const cdpUrl = config.cloakBrowserUrl ?? 'http://localhost:9222';

          let session;
          try {
            session = await openYouTubeVideo(url, cdpUrl);
          } catch (err) {
            return {
              content: [
                {
                  type: 'text',
                  text: `Fehler: CloakBrowser konnte das Video nicht öffnen — ${(err as Error).message}`,
                },
              ],
            };
          }

          const { browser, page, title } = session;
          let transcriptText: string;
          let method: string;

          try {
            const youtubeTranscript = await extractTranscript(page);

            if (youtubeTranscript) {
              transcriptText = youtubeTranscript.text;
              method = youtubeTranscript.method;
            } else {
              if (!config.whisperUrl && !config.openaiApiKey) {
                return {
                  content: [
                    {
                      type: 'text',
                      text: 'Fehler: Kein YouTube-Transkript gefunden. Konfiguriere whisperUrl (lokaler Whisper-Server via Docker) oder openaiApiKey (OpenAI Whisper API).',
                    },
                  ],
                };
              }
              const whisperResult = await transcribeWithWhisper(url, {
                whisperUrl: config.whisperUrl,
                openaiApiKey: config.openaiApiKey,
                proxy: config.proxy,
              });
              transcriptText = whisperResult.text;
              method = whisperResult.method;
            }
          } finally {
            await browser.close();
          }

          return {
            content: [
              {
                type: 'text',
                text: [
                  `**Titel:** ${title}`,
                  `**Transkriptions-Methode:** ${method}`,
                  '',
                  '---',
                  '',
                  transcriptText,
                ].join('\n'),
              },
            ],
          };
        },
      },
      { optional: true }
    );
  },
});
