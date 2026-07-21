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

export interface AppInstallationParameters {
  openaiApiKey?: string;
  openaiModel?: string;
}

const DEFAULT_MODEL = 'gpt-4o';

const ConfigScreen = () => {
  const [parameters, setParameters] = useState<AppInstallationParameters>({});
  const sdk = useSDK<ConfigAppSDK>();

  const onConfigure = useCallback(async () => {
    if (!parameters.openaiApiKey) {
      sdk.notifier.error('Please provide an OpenAI API key.');
      return false;
    }

    const currentState = await sdk.app.getCurrentState();
    return {
      parameters: {
        ...parameters,
        openaiModel: parameters.openaiModel || DEFAULT_MODEL,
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
          Adds a "Generate TL;DR" button to a text field. It reads every text field on the entry
          and produces a compressed TL;DR plus key takeaways using OpenAI. Assign this app as the
          editor for your TL;DR field in the content type's Appearance settings.
        </Paragraph>
        <FormControl isRequired>
          <FormControl.Label>OpenAI API key</FormControl.Label>
          <TextInput
            type="password"
            value={parameters.openaiApiKey ?? ''}
            onChange={(e) => setParameters({ ...parameters, openaiApiKey: e.target.value })}
            placeholder="sk-..."
          />
          <FormControl.HelpText>
            Used server-side by the app's function to call OpenAI. Never rendered in the entry
            editor.
          </FormControl.HelpText>
        </FormControl>
        <FormControl>
          <FormControl.Label>OpenAI model</FormControl.Label>
          <TextInput
            value={parameters.openaiModel ?? ''}
            onChange={(e) => setParameters({ ...parameters, openaiModel: e.target.value })}
            placeholder={DEFAULT_MODEL}
          />
          <FormControl.HelpText>Defaults to {DEFAULT_MODEL} if left empty.</FormControl.HelpText>
        </FormControl>
      </Form>
    </Flex>
  );
};

export default ConfigScreen;
