import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

/**
 * Reads key-value pairs from a local .env file if present.
 */
export function readDotEnv(envPath) {
  const envVars = {};
  try {
    if (!envPath || !fs.existsSync(envPath)) return envVars;
    const raw = fs.readFileSync(envPath, 'utf8');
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

/**
 * Resolves Gemini and server configuration from .env (local) or process.env (Vercel/cloud).
 */
export function getConfig(rootDir = process.cwd()) {
  const dotEnv = readDotEnv(path.join(rootDir, '.env'));
  return {
    apiKey: (dotEnv.GEMINI_API_KEY || process.env.GEMINI_API_KEY || '').trim(),
    defaultModel: (dotEnv.GEMINI_MODEL || process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim(),
    port: Number(dotEnv.PORT || process.env.PORT || 3000) || 3000
  };
}

/**
 * Fetches available Gemini text generation models sorted by preference.
 */
export async function fetchGeminiModels(apiKey) {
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

/**
 * Calls the Gemini generateContent endpoint for a given model and payload.
 */
export async function callGeminiGenerateContent(apiKey, model, body) {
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

/**
 * Executes a chat generation request with automatic 404 model fallback.
 */
export async function generateChatReply(cfg, body = {}) {
  let model = (typeof body.model === 'string' && body.model.trim()) ? body.model.trim() : cfg.defaultModel;
  const payload = {
    systemInstruction: body.systemInstruction,
    contents: body.contents,
    tools: body.tools,
    generationConfig: body.generationConfig || { temperature: 0.7, maxOutputTokens: 900 }
  };

  try {
    return await callGeminiGenerateContent(cfg.apiKey, model, payload);
  } catch (err) {
    if (err.status !== 404) throw err;

    const fallbackCandidates = ['gemini-3.5-flash-lite', 'gemini-flash-latest'];
    const models = await fetchGeminiModels(cfg.apiKey);
    const candidateId = fallbackCandidates.find(id => id !== model && models.some(m => m.id === id))
      || models.find(m => m.id !== model)?.id;
    if (!candidateId) throw err;

    model = candidateId;
    const data = await callGeminiGenerateContent(cfg.apiKey, model, payload);
    data.resolvedModel = model;
    return data;
  }
}
