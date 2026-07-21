import { useEffect, useState } from 'react';
import { Button, Flex, Note, Textarea } from '@contentful/f36-components';
import { FieldAppSDK } from '@contentful/app-sdk';
import { useSDK } from '@contentful/react-apps-toolkit';
import { documentToPlainTextString } from '@contentful/rich-text-plain-text-renderer';

const TEXTUAL_FIELD_TYPES = ['Symbol', 'Text', 'RichText'];

// How many levels of linked entries (blocks, and blocks nested inside
// blocks) to resolve when gathering content.
const MAX_REFERENCE_DEPTH = 2;

type EntryLink = { sys?: { type?: string; linkType?: string; id?: string } };

function isEntryLink(value: unknown): value is EntryLink & { sys: { id: string } } {
  const link = value as EntryLink;
  return link?.sys?.type === 'Link' && link.sys.linkType === 'Entry' && Boolean(link.sys.id);
}

function plainTextFromValue(fieldType: string, itemsType: string | undefined, value: unknown): string {
  if (fieldType === 'RichText') {
    return documentToPlainTextString(value as Parameters<typeof documentToPlainTextString>[0]);
  }
  if (fieldType === 'Array' && itemsType === 'Symbol') {
    return (value as string[]).join(', ');
  }
  return String(value);
}

/**
 * Resolves a linked entry via the CMA and extracts its textual content,
 * recursing into any entries it links to (nested blocks) up to
 * MAX_REFERENCE_DEPTH.
 */
async function collectLinkedEntryContent(
  sdk: FieldAppSDK,
  entryId: string,
  locale: string,
  depth: number,
  visited: Set<string>,
  contentTypeCache: Map<string, any>
): Promise<string[]> {
  if (depth > MAX_REFERENCE_DEPTH || visited.has(entryId)) return [];
  visited.add(entryId);

  let entry: any;
  try {
    entry = await sdk.cma.entry.get({ entryId });
  } catch {
    // Broken or inaccessible reference; skip it rather than failing the whole run.
    return [];
  }

  const contentTypeId = entry.sys.contentType.sys.id;
  let contentType = contentTypeCache.get(contentTypeId);
  if (!contentType) {
    contentType = await sdk.cma.contentType.get({ contentTypeId });
    contentTypeCache.set(contentTypeId, contentType);
  }

  const defaultLocale = sdk.locales.default;
  const sections: string[] = [];
  const nestedLinks: string[] = [];

  for (const ctField of contentType.fields as any[]) {
    const localized = entry.fields?.[ctField.id];
    if (!localized) continue;
    const value = localized[locale] ?? localized[defaultLocale];
    if (value === undefined || value === null) continue;

    const isTextual = TEXTUAL_FIELD_TYPES.includes(ctField.type);
    const isSymbolArray = ctField.type === 'Array' && ctField.items?.type === 'Symbol';

    if (isTextual || isSymbolArray) {
      const text = plainTextFromValue(ctField.type, ctField.items?.type, value).trim();
      if (text) sections.push(`${ctField.name}: ${text}`);
    } else if (isEntryLink(value)) {
      nestedLinks.push(value.sys.id);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (isEntryLink(item)) nestedLinks.push(item.sys.id);
      }
    }
  }

  const result: string[] = [];
  if (sections.length > 0) {
    result.push(`[${contentType.name} block]\n${sections.join('\n')}`);
  }

  for (const nestedId of nestedLinks) {
    result.push(
      ...(await collectLinkedEntryContent(sdk, nestedId, locale, depth + 1, visited, contentTypeCache))
    );
  }

  return result;
}

/**
 * Collects every text-bearing field on the entry (except the TL;DR field
 * itself) into a labeled plain-text blob for summarization. Reference
 * fields (e.g. a landing page's dynamic Blocks field) are resolved via the
 * CMA and their textual content is included too.
 */
async function collectEntryContent(sdk: FieldAppSDK): Promise<string> {
  const locale = sdk.field.locale;
  const sections: string[] = [];
  const visited = new Set<string>([sdk.ids.entry]);
  const contentTypeCache = new Map<string, any>();

  for (const ctField of sdk.contentType.fields) {
    if (ctField.id === sdk.field.id) continue;

    const entryField = sdk.entry.fields[ctField.id];
    if (!entryField) continue;

    const value = entryField.locales.includes(locale)
      ? entryField.getValue(locale)
      : entryField.getValue();
    if (value === undefined || value === null) continue;

    const isTextual = TEXTUAL_FIELD_TYPES.includes(ctField.type);
    const isSymbolArray = ctField.type === 'Array' && ctField.items?.type === 'Symbol';

    if (isTextual || isSymbolArray) {
      const text = plainTextFromValue(ctField.type, ctField.items?.type, value).trim();
      if (text) sections.push(`${ctField.name}:\n${text}`);
      continue;
    }

    // Reference fields: a single linked entry, or an array of linked
    // entries such as a landing page's Blocks field.
    const links: string[] = [];
    if (isEntryLink(value)) {
      links.push(value.sys.id);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (isEntryLink(item)) links.push(item.sys.id);
      }
    }

    if (links.length > 0) {
      const blockSections: string[] = [];
      for (const entryId of links) {
        blockSections.push(
          ...(await collectLinkedEntryContent(sdk, entryId, locale, 1, visited, contentTypeCache))
        );
      }
      if (blockSections.length > 0) {
        sections.push(`${ctField.name}:\n\n${blockSections.join('\n\n')}`);
      }
    }
  }

  return sections.join('\n\n');
}

const Field = () => {
  const sdk = useSDK<FieldAppSDK>();
  const [value, setValue] = useState<string>(sdk.field.getValue() ?? '');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    sdk.window.startAutoResizer();
    const detach = sdk.field.onValueChanged((newValue?: string) => {
      setValue(newValue ?? '');
    });
    return () => {
      detach();
      sdk.window.stopAutoResizer();
    };
  }, [sdk]);

  const handleChange = async (newValue: string) => {
    setValue(newValue);
    if (newValue) {
      await sdk.field.setValue(newValue);
    } else {
      await sdk.field.removeValue();
    }
  };

  const handleGenerate = async () => {
    setError(null);
    setIsGenerating(true);
    try {
      const content = await collectEntryContent(sdk);
      if (!content) {
        setError('No text content found on this entry to summarize. Fill in some fields first.');
        return;
      }

      const { response } = await sdk.cma.appActionCall.createWithResponse(
        {
          spaceId: sdk.ids.space,
          environmentId: sdk.ids.environmentAlias ?? sdk.ids.environment,
          appDefinitionId: sdk.ids.app!,
          appActionId: 'generateTldr',
        },
        { parameters: { content } }
      );

      const result = JSON.parse(response.body);
      if (!result.ok) {
        throw new Error(result.error ?? 'TL;DR generation failed.');
      }

      await sdk.field.setValue(result.tldr);
      setValue(result.tldr);
      sdk.notifier.success('TL;DR generated. Review and tweak before publishing.');
    } catch (e) {
      const message = e instanceof Error ? e.message : 'TL;DR generation failed.';
      setError(message);
      sdk.notifier.error(message);
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <Flex flexDirection="column" gap="spacingS">
      <Textarea
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        rows={6}
        placeholder="A compressed TL;DR summary of this entry. Generate one automatically or write your own."
        isDisabled={isGenerating}
      />
      <Flex>
        <Button
          variant="secondary"
          onClick={handleGenerate}
          isLoading={isGenerating}
          isDisabled={isGenerating}
        >
          {isGenerating ? 'Generating TL;DR…' : 'Generate TL;DR'}
        </Button>
      </Flex>
      {error && (
        <Note variant="negative" title="Could not generate TL;DR">
          {error}
        </Note>
      )}
    </Flex>
  );
};

export default Field;
