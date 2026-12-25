import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

const authState = { user: null, loading: false, login: vi.fn(), logout: vi.fn() };

vi.mock('./context/AuthContext.jsx', () => ({
  useAuth: () => authState
}));

const { default: App } = await import('./App.jsx');

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  );
}

describe('App routing', () => {
  it('lazy-loads a route page and sets its document title', async () => {
    renderAt('/login');
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Sign in · PollWave'));
  });

  it('renders the not-found page for unknown routes', () => {
    renderAt('/does-not-exist');
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
