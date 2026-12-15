import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchGeminiModels, generateChatReply, getConfig } from './lib/gemini.js';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_HTML_PATH = path.join(ROOT_DIR, 'public', 'index.html');

function setCorsHeaders(req, res) {
  const origin = req.headers.origin;
  if (!origin || origin === 'null' || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin || '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function sendJson(req, res, statusCode, payload) {
  setCorsHeaders(req, res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Request body too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('Invalid JSON body.'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (req.method === 'OPTIONS') {
    setCorsHeaders(req, res);
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET' && (urlPath === '/' || urlPath === '/index.html')) {
    try {
      const html = fs.readFileSync(PUBLIC_HTML_PATH, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    } catch {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Could not load public/index.html');
    }
    return;
  }

  if (req.method === 'GET' && urlPath === '/api/status') {
    const cfg = getConfig(ROOT_DIR);
    sendJson(req, res, 200, {
      ok: true,
      configured: Boolean(cfg.apiKey),
      defaultModel: cfg.defaultModel
    });
    return;
  }

  if (req.method === 'GET' && urlPath === '/api/models') {
    const cfg = getConfig(ROOT_DIR);
    if (!cfg.apiKey) {
      sendJson(req, res, 503, { error: 'GEMINI_API_KEY is not set in .env.' });
      return;
    }
    try {
      const models = await fetchGeminiModels(cfg.apiKey);
      sendJson(req, res, 200, { models });
    } catch (err) {
      sendJson(req, res, err.status || 500, { error: err.message || 'Failed to fetch Gemini models.' });
    }
    return;
  }

  if (req.method === 'POST' && urlPath === '/api/chat') {
    const cfg = getConfig(ROOT_DIR);
    if (!cfg.apiKey) {
      sendJson(req, res, 503, { error: 'GEMINI_API_KEY is not set in .env. Add your key to .env and try again.' });
      return;
    }
    try {
      const body = await readJsonBody(req);
      const data = await generateChatReply(cfg, body);
      sendJson(req, res, 200, data);
    } catch (err) {
      sendJson(req, res, err.status || 500, { error: err.message || 'Gemini request failed.' });
    }
    return;
  }

  sendJson(req, res, 404, { error: 'Not found' });
});

const initialConfig = getConfig(ROOT_DIR);
const host = process.env.HOST || '127.0.0.1';
server.listen(initialConfig.port, host, () => {
  console.log(`ECOGEN EcoChat server running at http://localhost:${initialConfig.port}`);
  console.log(`Gemini API key configured in .env: ${initialConfig.apiKey ? 'YES' : 'NO (paste GEMINI_API_KEY in .env)'}`);
});
