import type { Document } from '@contentful/rich-text-types';
import { DEFAULT_TLDR_API_BASE_URL, getTldrApiUrl } from '../config';

export interface GenerateTldrApiRequest {
  content: string;
  openaiApiKey?: string;
  openaiModel?: string;
  apiBaseUrl?: string;
}

export type GenerateTldrApiResult =
  | { ok: true; tldr: Document }
  | { ok: false; error: string };

/**
 * Calls the hosted Lambda via API Gateway to generate a Rich Text TL;DR.
 */
export async function callGenerateTldrApi(
  request: GenerateTldrApiRequest
): Promise<Document> {
  const url = getTldrApiUrl(request.apiBaseUrl || DEFAULT_TLDR_API_BASE_URL);

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      content: request.content,
      openaiApiKey: request.openaiApiKey,
      openaiModel: request.openaiModel,
    }),
  });

  const rawText = await response.text();
  let result: GenerateTldrApiResult | Record<string, unknown>;
  try {
    result = JSON.parse(rawText) as GenerateTldrApiResult;
  } catch {
    throw new Error(
      `TL;DR API returned non-JSON (${response.status}) from ${url}: ${rawText.slice(0, 300)}`
    );
  }

  if (!response.ok || (result as GenerateTldrApiResult).ok !== true) {
    const typed = result as { ok?: boolean; error?: string; message?: string };
    const detail =
      typed.error || typed.message || rawText.slice(0, 300) || `HTTP ${response.status}`;
    throw new Error(`TL;DR API failed (${response.status}): ${detail}`);
  }

  return (result as Extract<GenerateTldrApiResult, { ok: true }>).tldr;
}
