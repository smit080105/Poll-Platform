import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authState = { user: { id: 'voter-1', role: 'PARTICIPANT' } };
const api = { get: vi.fn(), post: vi.fn() };

vi.mock('../context/AuthContext.jsx', () => ({ useAuth: () => authState }));
vi.mock('../services/api.js', () => ({ default: api }));

const { default: PollView } = await import('./PollView.jsx');

const openPoll = {
  id: 'poll-1',
  shortId: 'abc123',
  title: 'Garden budget',
  description: '',
  status: 'ACTIVE',
  startDate: new Date(Date.now() - 60_000).toISOString(),
  endDate: new Date(Date.now() + 3_600_000).toISOString(),
  organizer: { name: 'Board' },
  options: [{ id: 'opt-a', text: 'Plant trees' }, { id: 'opt-b', text: 'Build benches' }]
};

function renderPoll() {
  return render(
    <MemoryRouter initialEntries={['/poll/abc123']}>
      <Routes>
        <Route path="/poll/:shortId" element={<PollView />} />
      </Routes>
    </MemoryRouter>
  );
}

async function castVote(user) {
  await user.click(await screen.findByRole('button', { name: 'Plant trees' }));
  await user.click(screen.getByRole('button', { name: /submit vote/i }));
  await user.click(screen.getByRole('button', { name: /confirm vote/i }));
}

describe('PollView voting', () => {
  beforeEach(() => {
    authState.user = { id: 'voter-1', role: 'PARTICIPANT' };
    api.get.mockReset().mockImplementation(async (url) => (
      url.endsWith('/check') ? { data: { hasVoted: false } } : { data: openPoll }
    ));
    api.post.mockReset();
  });

  it('submits the selected option after confirmation', async () => {
    const user = userEvent.setup();
    api.post.mockResolvedValue({ data: {} });
    renderPoll();

    await castVote(user);

    expect(api.post).toHaveBeenCalledWith('/votes/poll-1', { optionId: 'opt-a' });
    expect(await screen.findByText(/already participated/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /submit vote/i })).not.toBeInTheDocument();
  });

  it('switches to the participated state when the server reports a prior ballot', async () => {
    const user = userEvent.setup();
    api.post.mockRejectedValue({
      response: { status: 409, data: { error: 'You have already voted in this poll.' } }
    });
    renderPoll();

    await castVote(user);

    expect(await screen.findByText(/already participated/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /submit vote/i })).not.toBeInTheDocument();
    expect(screen.queryByText('You have already voted in this poll.')).not.toBeInTheDocument();
  });

  it('keeps the form available and shows the error for other failures', async () => {
    const user = userEvent.setup();
    api.post.mockRejectedValue({ response: { status: 400, data: { error: 'This poll has ended.' } } });
    renderPoll();

    await castVote(user);

    expect(await screen.findByText('This poll has ended.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /submit vote/i })).toBeInTheDocument();
  });

  it('asks signed-out visitors to sign in instead of offering the vote form', async () => {
    authState.user = null;
    renderPoll();

    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /submit vote/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Plant trees' })).toBeDisabled();
  });
});
