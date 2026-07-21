import type {
  AppActionRequest,
  FunctionEventContext,
  FunctionEventHandler,
  FunctionTypeEnum,
} from '@contentful/node-apps-toolkit';
import { DEFAULT_MODEL, generateTldr } from '../src/lib/generateTldr';

/**
 * App Action function for server-side TL;DR generation.
 *
 * NOT CURRENTLY DEPLOYED: the Contentful organization is not entitled to App
 * Functions, so the app calls OpenAI from the browser instead (see
 * src/locations/Field.tsx). If the org is upgraded, re-add this function and
 * the generateTldr action to contentful-app-manifest.json, restore
 * `contentful-app-scripts build-functions --ci` to the build script, and
 * switch Field.tsx back to invoking the app action.
 */

type GenerateTldrParameters = {
  content: string;
};

import type { Document } from '@contentful/rich-text-types';

type GenerateTldrResult =
  | { ok: true; tldr: Document }
  | { ok: false; error: string };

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
    const tldr = await generateTldr(content, apiKey, parameters.openaiModel || DEFAULT_MODEL);
    return { ok: true, tldr };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'TL;DR generation failed.',
    };
  }
};
