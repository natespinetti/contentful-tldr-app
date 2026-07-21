import Field from './Field';
import { fireEvent, render, waitFor } from '@testing-library/react';
import { mockCma, mockSdk } from '../../test/mocks';
import { vi } from 'vitest';

vi.mock('@contentful/react-apps-toolkit', () => ({
  useSDK: () => mockSdk,
  useCMA: () => mockCma,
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
      { id: 'tldr', name: 'TL;DR', type: 'Text' },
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
    mockSdk.cma.appActionCall.createWithResponse.mockResolvedValue({
      response: { body: JSON.stringify({ ok: true, tldr: 'TL;DR: generated summary' }) },
    });

    const { getByText } = render(<Field />);
    fireEvent.click(getByText('Generate TL;DR'));

    await waitFor(() =>
      expect(mockSdk.cma.appActionCall.createWithResponse).toHaveBeenCalled()
    );

    const [, { parameters }] = mockSdk.cma.appActionCall.createWithResponse.mock.calls[0];
    expect(parameters.content).toContain('Landing page title');
    expect(parameters.content).toContain('Hero block heading');
    expect(parameters.content).toContain('Hero block body copy');
    expect(parameters.content).toContain('[Hero block]');

    await waitFor(() =>
      expect(mockSdk.field.setValue).toHaveBeenCalledWith('TL;DR: generated summary')
    );
  });
});
