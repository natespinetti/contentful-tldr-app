import Field from './Field';
import { fireEvent, render, waitFor } from '@testing-library/react';
import { mockCma, mockSdk } from '../../test/mocks';
import { BLOCKS } from '@contentful/rich-text-types';
import { vi } from 'vitest';

vi.mock('@contentful/react-apps-toolkit', () => ({
  useSDK: () => mockSdk,
  useCMA: () => mockCma,
}));

vi.mock('@contentful/field-editor-rich-text', () => ({
  RichTextEditor: () => <div data-testid="rich-text-editor" />,
}));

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

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, tldr: tldrDocument }),
    });
    vi.stubGlobal('fetch', fetchMock);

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
});
