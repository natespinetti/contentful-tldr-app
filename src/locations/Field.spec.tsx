import Field from './Field';
import { fireEvent, render, waitFor } from '@testing-library/react';
import { mockCma, mockSdk } from '../../test/mocks';
import { BLOCKS, INLINES } from '@contentful/rich-text-types';
import { vi } from 'vitest';

vi.mock('@contentful/react-apps-toolkit', () => ({
  useSDK: () => mockSdk,
  useCMA: () => mockCma,
}));

vi.mock('@contentful/field-editor-rich-text', () => ({
  RichTextEditor: () => <div data-testid="rich-text-editor" />,
}));

const tldrDocument = {
  nodeType: BLOCKS.DOCUMENT,
  data: {},
  content: [
    {
      nodeType: BLOCKS.PARAGRAPH,
      data: {},
      content: [{ nodeType: 'text', value: 'generated summary', marks: [], data: {} }],
    },
  ],
};

function stubGenerateApi() {
  const payload = JSON.stringify({ ok: true, tldr: tldrDocument });
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    text: async () => payload,
    json: async () => JSON.parse(payload),
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('Field component', () => {
  it('renders the Generate TL;DR button', () => {
    const { getByText } = render(<Field />);

    expect(getByText('Generate TL;DR')).toBeInTheDocument();
  });

  it('collects surface fields and dives into linked block entries', async () => {
    mockSdk.contentType.fields = [
      { id: 'title', name: 'Title', type: 'Symbol' },
      { id: 'blocks', name: 'Blocks', type: 'Array', items: { type: 'Link', linkType: 'Entry' } },
      { id: 'tldr', name: 'TL;DR', type: 'RichText' },
    ];
    mockSdk.entry.fields = {
      title: {
        id: 'title',
        locales: ['en-US'],
        getValue: vi.fn().mockReturnValue('Landing page title'),
      },
      blocks: {
        id: 'blocks',
        locales: ['en-US'],
        getValue: vi
          .fn()
          .mockReturnValue([{ sys: { type: 'Link', linkType: 'Entry', id: 'block-1' } }]),
      },
    };
    mockSdk.cma.entry.get.mockResolvedValue({
      sys: { contentType: { sys: { id: 'heroBlock' } } },
      fields: {
        heading: { 'en-US': 'Hero block heading' },
        body: { 'en-US': 'Hero block body copy' },
      },
    });
    mockSdk.cma.contentType.get.mockResolvedValue({
      name: 'Hero',
      fields: [
        { id: 'heading', name: 'Heading', type: 'Symbol' },
        { id: 'body', name: 'Body', type: 'Text' },
      ],
    });

    const fetchMock = stubGenerateApi();

    const { getByText } = render(<Field />);
    fireEvent.click(getByText('Generate TL;DR'));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toContain('/TLDR_Generator');
    const body = JSON.parse(options.body);
    expect(body.content).toContain('Landing page title');
    expect(body.content).toContain('Hero block heading');
    expect(body.content).toContain('Hero block body copy');
    expect(body.content).toContain('[Hero block]');

    await waitFor(() => expect(mockSdk.field.setValue).toHaveBeenCalledWith(tldrDocument));
  });

  it('resolves entries embedded inside a Rich Text Content field', async () => {
    mockSdk.contentType.fields = [
      { id: 'content', name: 'Content', type: 'RichText' },
      { id: 'tldr', name: 'TL;DR', type: 'RichText' },
    ];
    mockSdk.entry.fields = {
      content: {
        id: 'content',
        locales: ['en-US'],
        getValue: vi.fn().mockReturnValue({
          nodeType: BLOCKS.DOCUMENT,
          data: {},
          content: [
            {
              nodeType: BLOCKS.PARAGRAPH,
              data: {},
              content: [{ nodeType: 'text', value: 'Intro paragraph.', marks: [], data: {} }],
            },
            {
              nodeType: BLOCKS.EMBEDDED_ENTRY,
              data: {
                target: { sys: { type: 'Link', linkType: 'Entry', id: 'callout-1' } },
              },
              content: [],
            },
            {
              nodeType: BLOCKS.PARAGRAPH,
              data: {},
              content: [
                {
                  nodeType: INLINES.EMBEDDED_ENTRY,
                  data: {
                    target: { sys: { type: 'Link', linkType: 'Entry', id: 'badge-1' } },
                  },
                  content: [],
                },
                { nodeType: 'text', value: ' after inline embed.', marks: [], data: {} },
              ],
            },
          ],
        }),
      },
    };

    mockSdk.cma.entry.get.mockImplementation(async ({ entryId }: { entryId: string }) => {
      if (entryId === 'callout-1') {
        return {
          sys: { contentType: { sys: { id: 'callout' } } },
          fields: {
            title: { 'en-US': 'Callout title' },
            body: { 'en-US': 'Callout body copy' },
          },
        };
      }
      return {
        sys: { contentType: { sys: { id: 'badge' } } },
        fields: {
          label: { 'en-US': 'Inline badge label' },
        },
      };
    });
    mockSdk.cma.contentType.get.mockImplementation(async ({ contentTypeId }: { contentTypeId: string }) => {
      if (contentTypeId === 'callout') {
        return {
          name: 'Callout',
          fields: [
            { id: 'title', name: 'Title', type: 'Symbol' },
            { id: 'body', name: 'Body', type: 'Text' },
          ],
        };
      }
      return {
        name: 'Badge',
        fields: [{ id: 'label', name: 'Label', type: 'Symbol' }],
      };
    });

    const fetchMock = stubGenerateApi();

    const { getByText } = render(<Field />);
    fireEvent.click(getByText('Generate TL;DR'));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());

    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.content).toContain('Intro paragraph.');
    expect(body.content).toContain('Callout title');
    expect(body.content).toContain('Callout body copy');
    expect(body.content).toContain('[Callout block]');
    expect(body.content).toContain('Inline badge label');
    expect(body.content).toContain('[Badge block]');
    expect(mockSdk.cma.entry.get).toHaveBeenCalledWith({ entryId: 'callout-1' });
    expect(mockSdk.cma.entry.get).toHaveBeenCalledWith({ entryId: 'badge-1' });
  });
});
