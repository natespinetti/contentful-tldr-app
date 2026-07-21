/** Default API Gateway base for the TL;DR Lambda (no trailing slash). */
export const DEFAULT_TLDR_API_BASE_URL =
  'https://3cr4uu53af.execute-api.us-east-2.amazonaws.com';

/** Path mapped to the Lambda on API Gateway. */
export const TLDR_API_PATH = '/TLDR_Generator';

export function getTldrApiUrl(baseUrl = DEFAULT_TLDR_API_BASE_URL): string {
  const base = baseUrl.replace(/\/$/, '');
  return `${base}${TLDR_API_PATH}`;
}
