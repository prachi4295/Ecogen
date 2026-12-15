import { getConfig } from '../lib/gemini.js';

/**
 * Reports whether the Gemini API key is configured and the default model name.
 */
export function GET() {
  const cfg = getConfig();
  return Response.json({
    ok: true,
    configured: Boolean(cfg.apiKey),
    defaultModel: cfg.defaultModel
  });
}
