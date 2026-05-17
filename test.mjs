// Standalone test runner — simulates Openclaw calling the plugin.
// Run via: docker compose run --rm test
import pluginEntry from './dist/index.js';

const VIDEO_URL = 'https://www.youtube.com/watch?v=hijCxY4Idts';

// Mock OpenClawPluginApi — captures the registered tool and provides config
let tool = null;
const mockApi = {
  pluginConfig: {
    cloakBrowserUrl: process.env.CLOAK_URL   ?? 'http://cloakbrowser:9222',
    whisperUrl:      process.env.WHISPER_URL  ?? 'http://whisper:8000',
  },
  registerTool(t) {
    tool = t;
  },
};

pluginEntry.register(mockApi);

if (!tool) {
  console.error('No tool registered — check plugin entry.');
  process.exit(1);
}

console.log('=== YouTube Summarizer — Test ===');
console.log(`Video   : ${VIDEO_URL}`);
console.log(`Cloak   : ${mockApi.pluginConfig.cloakBrowserUrl}`);
console.log(`Whisper : ${mockApi.pluginConfig.whisperUrl}`);
console.log('');

try {
  const result = await tool.execute('test-run', { url: VIDEO_URL });

  if (!result?.content?.length) {
    console.error('Empty result returned.');
    process.exit(1);
  }

  for (const block of result.content) {
    console.log(block.text);
  }
} catch (err) {
  console.error('Exception:', err.message);
  console.error(err.stack);
  process.exit(1);
}
