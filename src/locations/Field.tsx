import { useEffect, useState } from 'react';
import { Button, Flex, Note, Textarea } from '@contentful/f36-components';
import { FieldAppSDK } from '@contentful/app-sdk';
import { useSDK } from '@contentful/react-apps-toolkit';
import { documentToPlainTextString } from '@contentful/rich-text-plain-text-renderer';

const TEXTUAL_FIELD_TYPES = ['Symbol', 'Text', 'RichText'];

/**
 * Collects every text-bearing field on the entry (except the TL;DR field
 * itself) into a labeled plain-text blob for summarization.
 */
function collectEntryContent(sdk: FieldAppSDK): string {
  const locale = sdk.field.locale;
  const sections: string[] = [];

  for (const ctField of sdk.contentType.fields) {
    if (ctField.id === sdk.field.id) continue;

    const isTextual = TEXTUAL_FIELD_TYPES.includes(ctField.type);
    const isSymbolArray = ctField.type === 'Array' && ctField.items?.type === 'Symbol';
    if (!isTextual && !isSymbolArray) continue;

    const entryField = sdk.entry.fields[ctField.id];
    if (!entryField) continue;

    const value = entryField.locales.includes(locale)
      ? entryField.getValue(locale)
      : entryField.getValue();
    if (value === undefined || value === null) continue;

    let text = '';
    if (ctField.type === 'RichText') {
      text = documentToPlainTextString(value);
    } else if (isSymbolArray) {
      text = (value as string[]).join(', ');
    } else {
      text = String(value);
    }

    if (text.trim()) {
      sections.push(`${ctField.name}:\n${text.trim()}`);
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

    const content = collectEntryContent(sdk);
    if (!content) {
      setError('No text content found on this entry to summarize. Fill in some fields first.');
      return;
    }

    setIsGenerating(true);
    try {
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
