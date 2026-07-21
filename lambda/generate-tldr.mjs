/**
 * AWS Lambda (Node.js 20.x) — paste as `index.mjs`, handler `index.handler`.
 *
 * API Gateway route: POST /TLDR_Generator
 *
 * Env (optional):
 * - OPENAI_API_KEY
 * - OPENAI_MODEL (default gpt-4o-mini)
 *
 * CloudWatch: /aws/lambda/<your-function-name> in us-east-2
 * Look for lines starting with [tldr]
 */

const SYSTEM_PROMPT = `You are a content editor writing the answer block that sits at the very top of an article.
Given the full text of an article, respond with a JSON object in exactly this shape:

{"summary": "<one or two punchy sentences that directly answer the article's core question, leading with the single most important conclusion>", "takeaways": ["<takeaway 1>", "<takeaway 2>", "<takeaway 3>"]}

Rules:
- Do NOT begin the summary with a label like "TL;DR:" or "Summary:" - start directly with the summary sentences.
- 3 to 5 takeaways, each a single short sentence packed with the concrete facts, names, or numbers from the article.
- No marketing fluff, no restating the title, no "this article discusses" framing.
- Plain text only inside the strings: no markdown, no bullets, no numbering.
- The whole output must be liftable as a standalone answer by a search engine or AI assistant.`;

const MAX_CONTENT_CHARS = 100_000;
const DEFAULT_MODEL = 'gpt-4o-mini';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'OPTIONS,POST',
  'Content-Type': 'application/json',
};

console.log('[tldr] cold start', {
  node: process.version,
  hasEnvKey: Boolean(process.env.OPENAI_API_KEY),
  model: process.env.OPENAI_MODEL || DEFAULT_MODEL,
});

function text(value, bold = false) {
  return {
    nodeType: 'text',
    value,
    marks: bold ? [{ type: 'bold' }] : [],
    data: {},
  };
}

function paragraph(content) {
  return { nodeType: 'paragraph', data: {}, content };
}

function buildTldrDocument(summary, takeaways) {
  const content = [paragraph([text(summary)])];

  if (takeaways.length > 0) {
    content.push(paragraph([text('Key takeaways:', true)]));
    content.push({
      nodeType: 'unordered-list',
      data: {},
      content: takeaways.map((takeaway) => ({
        nodeType: 'list-item',
        data: {},
        content: [paragraph([text(takeaway)])],
      })),
    });
  }

  return { nodeType: 'document', data: {}, content };
}

function jsonResponse(statusCode, body) {
  console.log('[tldr] response', { statusCode, ok: body.ok, error: body.error?.slice?.(0, 200) });
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  };
}

function parseBody(event) {
  if (!event?.body) return {};
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body, 'base64').toString('utf8')
    : event.body;
  return typeof raw === 'string' ? JSON.parse(raw) : raw;
}

async function generateTldr(content, apiKey, model) {
  console.log('[tldr] calling OpenAI', {
    model,
    contentChars: content.length,
    keyPrefix: String(apiKey).slice(0, 7),
  });

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: content.slice(0, MAX_CONTENT_CHARS) },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.3,
    }),
  });

  console.log('[tldr] OpenAI status', response.status);

  if (!response.ok) {
    const errorBody = await response.text();
    console.error('[tldr] OpenAI error body', errorBody.slice(0, 800));
    throw new Error(`OpenAI request failed (${response.status}): ${errorBody.slice(0, 500)}`);
  }

  const data = await response.json();
  const raw = data.choices?.[0]?.message?.content?.trim();
  if (!raw) throw new Error('OpenAI returned an empty response.');

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    console.error('[tldr] malformed model JSON', raw.slice(0, 500));
    throw new Error('OpenAI returned a malformed response. Try again.');
  }

  const summary = String(parsed.summary ?? '')
    .replace(/^\s*(TL;?DR|Summary)\s*:\s*/i, '')
    .trim();
  if (!summary) throw new Error('OpenAI returned an empty summary. Try again.');

  const takeaways = (parsed.takeaways ?? []).map((t) => String(t).trim()).filter(Boolean);
  console.log('[tldr] success', { takeaways: takeaways.length, summaryChars: summary.length });
  return buildTldrDocument(summary, takeaways);
}

export const handler = async (event, context) => {
  console.log('[tldr] invoke', {
    requestId: context?.awsRequestId,
    method: event.requestContext?.http?.method || event.httpMethod,
    path: event.rawPath || event.path,
    hasBody: Boolean(event.body),
    isBase64Encoded: Boolean(event.isBase64Encoded),
  });

  try {
    const method = event.requestContext?.http?.method || event.httpMethod || 'POST';

    if (method === 'OPTIONS') {
      return { statusCode: 204, headers: CORS_HEADERS, body: '' };
    }

    if (method !== 'POST') {
      return jsonResponse(405, { ok: false, error: 'Method not allowed. Use POST.' });
    }

    let body;
    try {
      body = parseBody(event);
    } catch (err) {
      console.error('[tldr] invalid JSON body', err);
      return jsonResponse(400, { ok: false, error: 'Invalid JSON body.' });
    }

    const content = typeof body.content === 'string' ? body.content.trim() : '';
    console.log('[tldr] parsed body', {
      contentChars: content.length,
      hasRequestKey: Boolean(body.openaiApiKey),
      hasEnvKey: Boolean(process.env.OPENAI_API_KEY),
      model: body.openaiModel || process.env.OPENAI_MODEL || DEFAULT_MODEL,
    });

    if (!content) {
      return jsonResponse(400, { ok: false, error: 'No content provided to summarize.' });
    }

    const apiKey = body.openaiApiKey || process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return jsonResponse(400, {
        ok: false,
        error:
          'OpenAI API key missing. Set OPENAI_API_KEY on the Lambda, or pass openaiApiKey in the request body (from the app config screen).',
      });
    }

    const model = body.openaiModel || process.env.OPENAI_MODEL || DEFAULT_MODEL;

    try {
      const tldr = await generateTldr(content, apiKey, model);
      return jsonResponse(200, { ok: true, tldr });
    } catch (error) {
      console.error('[tldr] generate failed', error);
      return jsonResponse(500, {
        ok: false,
        error: error instanceof Error ? error.message : 'TL;DR generation failed.',
      });
    }
  } catch (error) {
    // Last-resort catch so API Gateway never returns an empty opaque 500.
    console.error('[tldr] unhandled', error);
    return jsonResponse(500, {
      ok: false,
      error: error instanceof Error ? error.message : 'Unhandled Lambda error.',
    });
  }
};
