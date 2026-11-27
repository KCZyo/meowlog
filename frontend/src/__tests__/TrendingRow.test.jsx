// src/__tests__/TrendingRow.test.jsx - the trending strip: chips only appear when the
// server reports tags; a quiet week or a failed call renders nothing at all.

import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import TrendingRow from '../components/TrendingRow.jsx';
import * as api from '../api.js';

vi.mock('../api.js', () => ({
  getTrending: vi.fn(),
}));

beforeEach(() => {
  api.getTrending.mockReset();
});

describe('TrendingRow', () => {
  it('renders one linked chip per trending tag', async () => {
    api.getTrending.mockResolvedValue([{ tag: 'cats', uses: 4 }, { tag: 'deadline', uses: 2 }]);
    render(
      <MemoryRouter>
        <TrendingRow />
      </MemoryRouter>,
    );
    const row = await screen.findByRole('navigation', { name: 'Trending tags this week' });
    expect(row).toHaveTextContent('#cats');
    expect(row).toHaveTextContent('#deadline');
    expect(screen.getByRole('link', { name: /#cats/ })).toHaveAttribute('href', '/tag/cats');
  });

  it('renders nothing at all on a quiet week', async () => {
    api.getTrending.mockResolvedValue([]);
    const { container } = render(
      <MemoryRouter>
        <TrendingRow />
      </MemoryRouter>,
    );
    await waitFor(() => expect(api.getTrending).toHaveBeenCalled());
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('a failed call is a quiet week, not an error page', async () => {
    api.getTrending.mockRejectedValue(new Error('offline'));
    const { container } = render(
      <MemoryRouter>
        <TrendingRow />
      </MemoryRouter>,
    );
    await waitFor(() => expect(api.getTrending).toHaveBeenCalled());
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
