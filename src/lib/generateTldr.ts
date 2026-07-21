const SYSTEM_PROMPT = `You are a content editor writing the answer block that sits at the very top of an article.
Given the full text of an article, produce a compressed, skimmable summary in this exact plain-text format:

<one or two punchy sentences that directly answer the article's core question, leading with the single most important conclusion>

Key takeaways:
- <takeaway 1>
- <takeaway 2>
- <takeaway 3>

Rules:
- Do NOT begin with a label like "TL;DR:" or "Summary:" - start directly with the summary sentences.
- 3 to 5 takeaways, each a single short sentence packed with the concrete facts, names, or numbers from the article.
- No marketing fluff, no restating the title, no "this article discusses" framing.
- Plain text only: no markdown headings, no bold markers, no numbering.
- The whole output must be liftable as a standalone answer by a search engine or AI assistant.`;

// Keep the request bounded; roughly 100k characters is far more article text
// than any summary needs and stays well inside model context limits.
const MAX_CONTENT_CHARS = 100_000;

export const DEFAULT_MODEL = 'gpt-4o';

export async function generateTldr(
  content: string,
  apiKey: string,
  model: string = DEFAULT_MODEL
): Promise<string> {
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
  const tldr = data.choices?.[0]?.message?.content?.trim();
  if (!tldr) {
    throw new Error('OpenAI returned an empty response.');
  }
  // Defensive: strip a leading label if the model adds one anyway.
  return tldr.replace(/^\s*(TL;?DR|Summary)\s*:\s*/i, '');
}
