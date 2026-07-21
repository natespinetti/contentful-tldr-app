import { useCallback, useState, useEffect } from 'react';
import { ConfigAppSDK } from '@contentful/app-sdk';
import {
  Flex,
  Form,
  FormControl,
  Heading,
  Paragraph,
  TextInput,
} from '@contentful/f36-components';
import { css } from 'emotion';
import { useSDK } from '@contentful/react-apps-toolkit';
import { DEFAULT_TLDR_API_BASE_URL } from '../config';

export interface AppInstallationParameters {
  openaiApiKey?: string;
  openaiModel?: string;
  tldrApiUrl?: string;
}

const DEFAULT_MODEL = 'gpt-4o-mini';

const ConfigScreen = () => {
  const [parameters, setParameters] = useState<AppInstallationParameters>({});
  const sdk = useSDK<ConfigAppSDK>();

  const onConfigure = useCallback(async () => {
    const currentState = await sdk.app.getCurrentState();
    return {
      parameters: {
        ...parameters,
        openaiModel: DEFAULT_MODEL,
        tldrApiUrl: DEFAULT_TLDR_API_BASE_URL,
      },
      targetState: currentState,
    };
  }, [parameters, sdk]);

  useEffect(() => {
    sdk.app.onConfigure(() => onConfigure());
  }, [sdk, onConfigure]);

  useEffect(() => {
    (async () => {
      const currentParameters: AppInstallationParameters | null = await sdk.app.getParameters();
      if (currentParameters) {
        setParameters(currentParameters);
      }
      sdk.app.setReady();
    })();
  }, [sdk]);

  return (
    <Flex flexDirection="column" className={css({ margin: '80px', maxWidth: '800px' })}>
      <Form>
        <Heading>TL;DR Generator</Heading>
        <Paragraph>
          Adds a "Generate TL;DR" button under a Rich Text field. It reads every text field on the
          entry (including linked blocks) and produces a TL;DR plus key
          takeaways. Assign this app as the editor for your TL;DR field in Appearance settings.
        </Paragraph>
        <FormControl>
          <FormControl.Label>OpenAI API key</FormControl.Label>
          <TextInput
            type="password"
            value={parameters.openaiApiKey ?? ''}
            onChange={(e) => setParameters({ ...parameters, openaiApiKey: e.target.value })}
            placeholder="sk-..."
          />
        </FormControl>
      </Form>
    </Flex>
  );
};

export default ConfigScreen;
