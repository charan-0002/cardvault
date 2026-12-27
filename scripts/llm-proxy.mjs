/**
 * Minimal local LLM proxy for CardVault (zero external npm dependencies).
 *
 * Why this exists:
 * - Never put private cloud API keys (like GROQ_API_KEY) inside React/Vite frontend code.
 * - This proxy runs ONLY on 127.0.0.1:3001 on your own laptop, reads GROQ_API_KEY
 *   from .env.local (gitignored) or your shell environment, and forwards ONLY the
 *   user-confirmed non-contact lines from CardVault's "Improve with AI" modal.
 *
 * Usage:
 *   npm run proxy
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function loadEnvLocal() {
  const envPath = path.join(rootDir, '.env.local');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvLocal();

const PORT = Number(process.env.LLM_PROXY_PORT || 3001);
const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const DEFAULT_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-20b';

function setCorsHeaders(req, res) {
  const origin = req.headers.origin || '';
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 32 * 1024) {
        reject(new Error('Request body too large.'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  setCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET' && req.url === '/health') {
    sendJson(res, 200, {
      ok: true,
      configured: Boolean(GROQ_API_KEY),
      provider: 'groq',
      defaultModel: DEFAULT_MODEL,
    });
    return;
  }

  if (req.method === 'POST' && req.url === '/api/classify') {
    if (!GROQ_API_KEY) {
      sendJson(res, 500, {
        error: 'GROQ_API_KEY is not set in .env.local or your environment.',
      });
      return;
    }

    let body;
    try {
      const raw = await readBody(req);
      body = JSON.parse(raw || '{}');
    } catch {
      sendJson(res, 400, { error: 'Invalid JSON request body.' });
      return;
    }

    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const model =
      typeof body.model === 'string' && body.model.trim()
        ? body.model.trim()
        : DEFAULT_MODEL;

    if (!prompt || prompt.length > 2000) {
      sendJson(res, 400, { error: 'Prompt must be a short non-empty text string.' });
      return;
    }

    try {
      const upstream = await fetch(GROQ_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${GROQ_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'user',
              content: prompt,
            },
          ],
        }),
      });

      const payload = await upstream.json();
      if (!upstream.ok) {
        const message =
          payload?.error?.message || `Upstream LLM returned HTTP ${upstream.status}.`;
        sendJson(res, upstream.status, { error: message });
        return;
      }

      const content = payload?.choices?.[0]?.message?.content ?? '';
      sendJson(res, 200, { response: content, model });
    } catch (err) {
      sendJson(res, 502, {
        error: err instanceof Error ? err.message : 'Failed to reach Groq API.',
      });
    }
    return;
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`CardVault local LLM proxy listening on http://127.0.0.1:${PORT}/api/classify`);
  console.log(`GROQ_API_KEY configured: ${Boolean(GROQ_API_KEY)} | Default model: ${DEFAULT_MODEL}`);
});
