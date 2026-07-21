import { BLOCKS, MARKS, type Document } from '@contentful/rich-text-types';

const SYSTEM_PROMPT = `You are a content editor writing the answer block that sits at the very top of an article.
Given the full text of an article, respond with a JSON object in exactly this shape:

{"summary": "<one or two punchy sentences that directly answer the article's core question, leading with the single most important conclusion>", "takeaways": ["<takeaway 1>", "<takeaway 2>", "<takeaway 3>"]}

Rules:
- Do NOT begin the summary with a label like "TL;DR:" or "Summary:" - start directly with the summary sentences.
- 3 to 5 takeaways, each a single short sentence packed with the concrete facts, names, or numbers from the article.
- No marketing fluff, no restating the title, no "this article discusses" framing.
- Plain text only inside the strings: no markdown, no bullets, no numbering.
- The whole output must be liftable as a standalone answer by a search engine or AI assistant.`;

// Keep the request bounded; roughly 100k characters is far more article text
// than any summary needs and stays well inside model context limits.
const MAX_CONTENT_CHARS = 100_000;

export const DEFAULT_MODEL = 'gpt-4o';

function text(value: string, bold = false) {
  return {
    nodeType: 'text' as const,
    value,
    marks: bold ? [{ type: MARKS.BOLD }] : [],
    data: {},
  };
}

function paragraph(content: ReturnType<typeof text>[]) {
  return { nodeType: BLOCKS.PARAGRAPH, data: {}, content };
}

/** Builds a Rich Text document: summary paragraph, bold "Key takeaways:" lead-in, bulleted list. */
export function buildTldrDocument(summary: string, takeaways: string[]): Document {
  const content: any[] = [paragraph([text(summary)])];

  if (takeaways.length > 0) {
    content.push(paragraph([text('Key takeaways:', true)]));
    content.push({
      nodeType: BLOCKS.UL_LIST,
      data: {},
      content: takeaways.map((takeaway) => ({
        nodeType: BLOCKS.LIST_ITEM,
        data: {},
        content: [paragraph([text(takeaway)])],
      })),
    });
  }

  return { nodeType: BLOCKS.DOCUMENT, data: {}, content } as Document;
}

export async function generateTldr(
  content: string,
  apiKey: string,
  model: string = DEFAULT_MODEL
): Promise<Document> {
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

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`OpenAI request failed (${response.status}): ${errorBody.slice(0, 500)}`);
  }

  const data = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const raw = data.choices?.[0]?.message?.content?.trim();
  if (!raw) {
    throw new Error('OpenAI returned an empty response.');
  }

  let parsed: { summary?: string; takeaways?: string[] };
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('OpenAI returned a malformed response. Try again.');
  }

  // Defensive: strip a leading label if the model adds one anyway.
  const summary = (parsed.summary ?? '').replace(/^\s*(TL;?DR|Summary)\s*:\s*/i, '').trim();
  if (!summary) {
    throw new Error('OpenAI returned an empty summary. Try again.');
  }
  const takeaways = (parsed.takeaways ?? []).map((t) => String(t).trim()).filter(Boolean);

  return buildTldrDocument(summary, takeaways);
}
