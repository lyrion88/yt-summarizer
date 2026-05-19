import { spawn } from 'node:child_process';
import { createReadStream, unlink } from 'node:fs';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import OpenAI from 'openai';

const unlinkAsync = promisify(unlink);

export interface WhisperResult {
  text: string;
  method: 'whisper';
}

export interface WhisperOptions {
  // URL of a local Whisper server (OpenAI-compatible, e.g. faster-whisper-server on :8000)
  whisperUrl?: string;
  // OpenAI API key — only needed when using OpenAI's hosted Whisper (no whisperUrl set)
  openaiApiKey?: string;
  // SOCKS5 proxy for yt-dlp (e.g. socks5://user:pass@host:1080)
  proxy?: string;
}

export async function transcribeWithWhisper(
  videoUrl: string,
  opts: WhisperOptions
): Promise<WhisperResult> {
  const videoId = extractVideoId(videoUrl);
  const baseName = `yt-audio-${videoId}-${Date.now()}`;
  const audioPath = join(tmpdir(), `${baseName}.mp3`);

  try {
    await downloadAudio(videoUrl, join(tmpdir(), baseName), opts.proxy);
    const text = await callWhisperApi(audioPath, opts);
    return { text, method: 'whisper' };
  } finally {
    await unlinkAsync(audioPath).catch(() => undefined);
  }
}

function extractVideoId(url: string): string {
  const match = url.match(/[?&]v=([^&]+)/) ?? url.match(/youtu\.be\/([^?#]+)/);
  return match?.[1] ?? `video-${Date.now()}`;
}

function downloadAudio(url: string, outputBase: string, proxy?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const args = [
      '-x',
      '--audio-format', 'mp3',
      '--audio-quality', '5',
      '--no-playlist',
      '--js-runtimes', 'node',
      '-o', outputBase,
    ];
    if (proxy) {
      args.push('--proxy', proxy);
    }
    args.push(url);
    
    const proc = spawn('yt-dlp', args);

    let stderr = '';
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    proc.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`yt-dlp failed (exit ${code}): ${stderr.slice(-500)}`));
      }
    });

    proc.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') {
        reject(new Error('yt-dlp nicht gefunden. Bitte installieren: pip install yt-dlp'));
      } else {
        reject(new Error(`yt-dlp konnte nicht gestartet werden: ${err.message}`));
      }
    });
  });
}

async function callWhisperApi(audioPath: string, opts: WhisperOptions): Promise<string> {
  const isLocal = !!opts.whisperUrl;

  const openai = new OpenAI({
    // Local faster-whisper-server doesn't need a real key
    apiKey: isLocal ? 'local' : (opts.openaiApiKey ?? ''),
    baseURL: isLocal ? `${opts.whisperUrl}/v1` : undefined,
  });

  const response = await openai.audio.transcriptions.create({
    file: createReadStream(audioPath),
    model: 'whisper-1',
  });

  return response.text;
}
