import { useEffect, useState } from 'react';
import { Button, Flex, Note } from '@contentful/f36-components';
import { FieldAppSDK } from '@contentful/app-sdk';
import { useSDK } from '@contentful/react-apps-toolkit';
import { documentToPlainTextString } from '@contentful/rich-text-plain-text-renderer';
import { BLOCKS, INLINES } from '@contentful/rich-text-types';
import { RichTextEditor } from '@contentful/field-editor-rich-text';
import { callGenerateTldrApi } from '../lib/callGenerateTldrApi';

const TEXTUAL_FIELD_TYPES = ['Symbol', 'Text', 'RichText'];

// How many levels of linked entries (blocks, and blocks nested inside
// blocks / rich text embeds) to resolve when gathering content.
const MAX_REFERENCE_DEPTH = 2;

const EMBEDDED_ENTRY_NODE_TYPES = new Set<string>([
  BLOCKS.EMBEDDED_ENTRY,
  INLINES.EMBEDDED_ENTRY,
]);

type EntryLink = { sys?: { type?: string; linkType?: string; id?: string } };

type RichTextNode = {
  nodeType?: string;
  data?: { target?: EntryLink };
  content?: RichTextNode[];
};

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

/** Collects unique entry IDs from embedded-entry-block / embedded-entry-inline nodes. */
function collectEmbeddedEntryIds(node: unknown, ids: string[] = [], seen = new Set<string>()): string[] {
  if (!node || typeof node !== 'object') return ids;

  const richTextNode = node as RichTextNode;
  if (richTextNode.nodeType && EMBEDDED_ENTRY_NODE_TYPES.has(richTextNode.nodeType)) {
    const target = richTextNode.data?.target;
    if (isEntryLink(target) && !seen.has(target.sys.id)) {
      seen.add(target.sys.id);
      ids.push(target.sys.id);
    }
  }

  if (Array.isArray(richTextNode.content)) {
    for (const child of richTextNode.content) {
      collectEmbeddedEntryIds(child, ids, seen);
    }
  }

  return ids;
}

async function resolveLinkedEntries(
  sdk: FieldAppSDK,
  entryIds: string[],
  locale: string,
  depth: number,
  visited: Set<string>,
  contentTypeCache: Map<string, any>
): Promise<string[]> {
  const sections: string[] = [];
  for (const entryId of entryIds) {
    sections.push(
      ...(await collectLinkedEntryContent(sdk, entryId, locale, depth, visited, contentTypeCache))
    );
  }
  return sections;
}

/**
 * Resolves a linked entry via the CMA and extracts its textual content,
 * recursing into any entries it links to (nested blocks and rich text
 * embeds) up to MAX_REFERENCE_DEPTH.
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
      if (ctField.type === 'RichText') {
        nestedLinks.push(...collectEmbeddedEntryIds(value));
      }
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

  result.push(
    ...(await resolveLinkedEntries(sdk, nestedLinks, locale, depth + 1, visited, contentTypeCache))
  );

  return result;
}

/**
 * Collects every text-bearing field on the entry (except the TL;DR field
 * itself) into a labeled plain-text blob for summarization. Reference
 * fields and entries embedded in Rich Text are resolved via the CMA.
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

      // Rich Text may also embed entries; resolve those for summarization.
      if (ctField.type === 'RichText') {
        const embedSections = await resolveLinkedEntries(
          sdk,
          collectEmbeddedEntryIds(value),
          locale,
          1,
          visited,
          contentTypeCache
        );
        if (embedSections.length > 0) {
          sections.push(
            text
              ? embedSections.join('\n\n')
              : `${ctField.name}:\n\n${embedSections.join('\n\n')}`
          );
        }
      }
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
      const blockSections = await resolveLinkedEntries(
        sdk,
        links,
        locale,
        1,
        visited,
        contentTypeCache
      );
      if (blockSections.length > 0) {
        sections.push(`${ctField.name}:\n\n${blockSections.join('\n\n')}`);
      }
    }
  }

  return sections.join('\n\n');
}

const Field = () => {
  const sdk = useSDK<FieldAppSDK>();
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    sdk.window.startAutoResizer();
    return () => {
      sdk.window.stopAutoResizer();
    };
  }, [sdk]);

  const handleGenerate = async () => {
    setError(null);
    setIsGenerating(true);
    try {
      const content = await collectEntryContent(sdk);
      if (!content) {
        setError('No text content found on this entry to summarize. Fill in some fields first.');
        return;
      }

      const { openaiApiKey, openaiModel, tldrApiUrl } = sdk.parameters.installation as {
        openaiApiKey?: string;
        openaiModel?: string;
        tldrApiUrl?: string;
      };

      const tldrDocument = await callGenerateTldrApi({
        content,
        openaiApiKey,
        openaiModel,
        apiBaseUrl: tldrApiUrl,
      });

      await sdk.field.setValue(tldrDocument);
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
      <RichTextEditor sdk={sdk} isInitiallyDisabled={false} withCharValidation={false} />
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
