import { vi } from 'vitest';

const mockSdk: any = {
  app: {
    onConfigure: vi.fn(),
    getParameters: vi.fn().mockReturnValueOnce({}),
    setReady: vi.fn(),
    getCurrentState: vi.fn(),
  },
  ids: {
    app: 'test-app',
    space: 'test-space',
    environment: 'master',
    entry: 'test-entry',
  },
  locales: {
    default: 'en-US',
  },
  parameters: {
    installation: {
      openaiApiKey: 'sk-test',
      openaiModel: 'gpt-4o',
    },
  },
  notifier: {
    success: vi.fn(),
    error: vi.fn(),
  },
  window: {
    startAutoResizer: vi.fn(),
    stopAutoResizer: vi.fn(),
  },
  field: {
    id: 'tldr',
    locale: 'en-US',
    getValue: vi.fn().mockReturnValue(''),
    setValue: vi.fn(),
    removeValue: vi.fn(),
    onValueChanged: vi.fn().mockReturnValue(() => {}),
  },
  entry: {
    fields: {
      title: {
        id: 'title',
        locales: ['en-US'],
        getValue: vi.fn().mockReturnValue('Test title'),
      },
      body: {
        id: 'body',
        locales: ['en-US'],
        getValue: vi.fn().mockReturnValue('Test body content'),
      },
    },
  },
  contentType: {
    fields: [
      { id: 'title', name: 'Title', type: 'Symbol' },
      { id: 'body', name: 'Body', type: 'Text' },
      { id: 'tldr', name: 'TL;DR', type: 'Text' },
    ],
  },
  cma: {
    appActionCall: {
      createWithResponse: vi.fn(),
    },
    entry: {
      get: vi.fn(),
    },
    contentType: {
      get: vi.fn(),
    },
  },
};

export { mockSdk };
