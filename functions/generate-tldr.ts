import type {
  AppActionRequest,
  FunctionEventContext,
  FunctionEventHandler,
  FunctionTypeEnum,
} from '@contentful/node-apps-toolkit';

type GenerateTldrParameters = {
  content: string;
};

type GenerateTldrResult =
  | { ok: true; tldr: string }
  | { ok: false; error: string };

const SYSTEM_PROMPT = `You are a content editor writing the answer block that sits at the very top of an article.
Given the full text of an article, produce a compressed, skimmable summary in this exact plain-text format:

TL;DR: <one or two punchy sentences that directly answer the article's core question, leading with the single most important conclusion>

Key takeaways:
- <takeaway 1>
- <takeaway 2>
- <takeaway 3>

Rules:
- 3 to 5 takeaways, each a single short sentence packed with the concrete facts, names, or numbers from the article.
- No marketing fluff, no restating the title, no "this article discusses" framing.
- Plain text only: no markdown headings, no bold markers, no numbering.
- The whole output must be liftable as a standalone answer by a search engine or AI assistant.`;

// Keep the request bounded; roughly 100k characters is far more article text
// than any summary needs and stays well inside model context limits.
const MAX_CONTENT_CHARS = 100_000;

export async function generateTldr(
  content: string,
  apiKey: string,
  model: string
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
  return tldr;
}

export const handler: FunctionEventHandler<FunctionTypeEnum.AppActionCall> = async (
  event: AppActionRequest<'Custom', GenerateTldrParameters>,
  context: FunctionEventContext
): Promise<GenerateTldrResult> => {
  const { content } = event.body;
  if (!content || !content.trim()) {
    return { ok: false, error: 'No content provided to summarize.' };
  }

  const parameters = (context.appInstallationParameters ?? {}) as {
    openaiApiKey?: string;
    openaiModel?: string;
  };
  const apiKey = parameters.openaiApiKey;
  if (!apiKey) {
    return {
      ok: false,
      error:
        'OpenAI API key is not configured. Set it on the app configuration screen and save.',
    };
  }

  try {
    const tldr = await generateTldr(content, apiKey, parameters.openaiModel || 'gpt-4o');
    return { ok: true, tldr };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'TL;DR generation failed.',
    };
  }
};
