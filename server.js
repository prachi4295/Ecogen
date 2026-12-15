const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT_DIR = __dirname;
const ENV_PATH = path.join(ROOT_DIR, '.env');
const PUBLIC_HTML_PATH = path.join(ROOT_DIR, 'public', 'index.html');

function readDotEnv() {
  const envVars = {};
  try {
    if (!fs.existsSync(ENV_PATH)) return envVars;
    const raw = fs.readFileSync(ENV_PATH, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      envVars[key] = val;
    }
  } catch (err) {
    console.error('Failed to read .env:', err.message);
  }
  return envVars;
}

function getConfig() {
  const dotEnv = readDotEnv();
  return {
    apiKey: (dotEnv.GEMINI_API_KEY || process.env.GEMINI_API_KEY || '').trim(),
    defaultModel: (dotEnv.GEMINI_MODEL || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
    port: Number(dotEnv.PORT || process.env.PORT || 3000) || 3000
  };
}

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
      } catch (e) {
        reject(new Error('Invalid JSON body.'));
      }
    });
    req.on('error', reject);
  });
}

async function fetchGeminiModels(apiKey) {
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
    method: 'GET',
    headers: { 'x-goog-api-key': apiKey }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Gemini models endpoint returned HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  const list = Array.isArray(data.models) ? data.models : [];
  const usable = list
    .filter(m =>
      Array.isArray(m.supportedGenerationMethods) &&
      m.supportedGenerationMethods.includes('generateContent') &&
      typeof m.name === 'string' &&
      m.name.includes('gemini') &&
      !/tts|imagen|veo|embedding|aqa|robotics|computer-use|transcribe|image/i.test(m.name)
    )
    .map(m => {
      const id = m.name.replace(/^models\//, '');
      const display = m.displayName && m.displayName !== id ? `${id} — ${m.displayName}` : id;
      return { id, label: display };
    });

  usable.sort((a, b) => {
    const score = id => (
      id === 'gemini-3.5-flash-lite' ? 0 :
      id === 'gemini-flash-latest' ? 1 :
      /3\.5-flash|3\.8-flash|3-flash/i.test(id) ? 2 :
      /flash/i.test(id) ? 3 :
      /pro/i.test(id) ? 4 : 5
    );
    return score(a.id) - score(b.id);
  });
  return usable;
}

async function callGeminiGenerateContent(apiKey, model, body) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Gemini API returned HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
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
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Could not load public/index.html');
    }
    return;
  }

  if (req.method === 'GET' && urlPath === '/api/status') {
    const cfg = getConfig();
    sendJson(req, res, 200, {
      ok: true,
      configured: Boolean(cfg.apiKey),
      defaultModel: cfg.defaultModel
    });
    return;
  }

  if (req.method === 'GET' && urlPath === '/api/models') {
    const cfg = getConfig();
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
    const cfg = getConfig();
    if (!cfg.apiKey) {
      sendJson(req, res, 503, { error: 'GEMINI_API_KEY is not set in .env. Add your key to .env and try again.' });
      return;
    }
    try {
      const body = await readJsonBody(req);
      let model = (typeof body.model === 'string' && body.model.trim()) ? body.model.trim() : cfg.defaultModel;
      const payload = {
        systemInstruction: body.systemInstruction,
        contents: body.contents,
        tools: body.tools,
        generationConfig: body.generationConfig || { temperature: 0.7, maxOutputTokens: 900 }
      };

      let data;
      try {
        data = await callGeminiGenerateContent(cfg.apiKey, model, payload);
      } catch (err) {
        if (err.status === 404) {
          const fallbackCandidates = ['gemini-3.5-flash-lite', 'gemini-flash-latest'];
          const models = await fetchGeminiModels(cfg.apiKey);
          const candidateId = fallbackCandidates.find(id => id !== model && models.some(m => m.id === id))
            || models.find(m => m.id !== model)?.id;
          if (candidateId) {
            model = candidateId;
            data = await callGeminiGenerateContent(cfg.apiKey, model, payload);
            data.resolvedModel = model;
          } else {
            throw err;
          }
        } else {
          throw err;
        }
      }

      sendJson(req, res, 200, data);
    } catch (err) {
      sendJson(req, res, err.status || 500, { error: err.message || 'Gemini request failed.' });
    }
    return;
  }

  sendJson(req, res, 404, { error: 'Not found' });
});

const initialConfig = getConfig();
server.listen(initialConfig.port, '127.0.0.1', () => {
  console.log(`ECOGEN EcoChat server running at http://localhost:${initialConfig.port}`);
  console.log(`Gemini API key configured in .env: ${initialConfig.apiKey ? 'YES' : 'NO (paste GEMINI_API_KEY in .env)'}`);
});
