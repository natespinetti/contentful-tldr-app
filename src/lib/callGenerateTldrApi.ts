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

  let result: GenerateTldrApiResult;
  try {
    result = (await response.json()) as GenerateTldrApiResult;
  } catch {
    throw new Error(
      `TL;DR API returned a non-JSON response (${response.status}). Check API Gateway routing to /TLDR_Generator.`
    );
  }

  if (!response.ok || !result.ok) {
    throw new Error(
      (!result.ok && result.error) || `TL;DR API failed (${response.status}).`
    );
  }

  return result.tldr;
}
