import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authState = { user: null, loading: false };

vi.mock('../context/AuthContext.jsx', () => ({
  useAuth: () => authState
}));

const { default: ProtectedRoute } = await import('./ProtectedRoute.jsx');

function renderAt(roles) {
  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <Routes>
        <Route path="/login" element={<p>Login page</p>} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute roles={roles}>
              <p>Organizer dashboard</p>
            </ProtectedRoute>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

describe('ProtectedRoute', () => {
  beforeEach(() => {
    authState.user = null;
    authState.loading = false;
  });

  it('shows a loading indicator while the session is being restored', () => {
    authState.loading = true;
    const { container } = renderAt(['ORGANIZER']);

    expect(container.querySelector('.loading-spinner')).toBeInTheDocument();
    expect(screen.queryByText('Organizer dashboard')).not.toBeInTheDocument();
  });

  it('redirects signed-out visitors to the login page', () => {
    renderAt(['ORGANIZER']);

    expect(screen.getByText('Login page')).toBeInTheDocument();
  });

  it('blocks accounts without the required role', () => {
    authState.user = { id: 'u1', role: 'PARTICIPANT' };
    renderAt(['ORGANIZER']);

    expect(screen.getByText("You don't have access to this page")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to your home' })).toHaveAttribute('href', '/home');
    expect(screen.queryByText('Organizer dashboard')).not.toBeInTheDocument();
  });

  it('renders the page for an allowed role', () => {
    authState.user = { id: 'u2', role: 'ORGANIZER' };
    renderAt(['ORGANIZER']);

    expect(screen.getByText('Organizer dashboard')).toBeInTheDocument();
  });
});
