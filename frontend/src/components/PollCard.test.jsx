import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import PollCard from './PollCard.jsx';

describe('PollCard', () => {
  it('shows private-ballot and publish controls for a draft', () => {
    const poll = {
      id: 'poll-1',
      shortId: 'abc123',
      title: 'Community decision',
      description: 'Choose a direction',
      status: 'DRAFT',
      createdAt: '2026-12-01T00:00:00.000Z',
      startDate: '2026-12-06T00:00:00.000Z',
      endDate: '2026-12-13T00:00:00.000Z',
      _count: { ballots: 0 }
    };

    render(
      <MemoryRouter>
        <PollCard poll={poll} onDelete={vi.fn()} onPublish={vi.fn()} />
      </MemoryRouter>
    );

    expect(screen.getByText('Private ballot')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish' })).toBeInTheDocument();
  });
});
