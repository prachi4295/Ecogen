import { fetchGeminiModels, getConfig } from '../lib/gemini.js';

/**
 * Lists available Gemini models for text generation.
 */
export async function GET() {
  const cfg = getConfig();
  if (!cfg.apiKey) {
    return Response.json(
      { error: 'GEMINI_API_KEY is not configured in environment variables.' },
      { status: 503 }
    );
  }
  try {
    const models = await fetchGeminiModels(cfg.apiKey);
    return Response.json({ models });
  } catch (err) {
    console.error('Failed to fetch Gemini models:', err);
    return Response.json(
      { error: err.message || 'Failed to fetch Gemini models.' },
      { status: err.status || 500 }
    );
  }
}
