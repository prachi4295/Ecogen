import { generateChatReply, getConfig } from '../lib/gemini.js';

/**
 * Proxies EcoChat chat requests to the Google Gemini API.
 */
export async function POST(request) {
  const cfg = getConfig();
  if (!cfg.apiKey) {
    return Response.json(
      { error: 'GEMINI_API_KEY is not configured in environment variables.' },
      { status: 503 }
    );
  }
  let body;
  try {
    body = await request.json();
  } catch (err) {
    console.error('Invalid JSON body in /api/chat:', err);
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  try {
    const data = await generateChatReply(cfg, body);
    return Response.json(data);
  } catch (err) {
    console.error('Gemini /api/chat request failed:', err);
    return Response.json(
      { error: err.message || 'Gemini request failed.' },
      { status: err.status || 500 }
    );
  }
}
