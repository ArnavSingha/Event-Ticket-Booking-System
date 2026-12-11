import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RequireAuth } from '../App';
import { AuthProvider } from './AuthContext';
import { TOKEN_STORAGE_KEY } from './tokenStorage';
import { useAuth } from './useAuth';

const mockGetMe = vi.fn();
const mockLogin = vi.fn();
const mockRegister = vi.fn();

vi.mock('../api/client', () => ({
  ApiError: class ApiError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  },
  apiClient: {
    getMe: (...args: unknown[]) => mockGetMe(...args),
    login: (...args: unknown[]) => mockLogin(...args),
    register: (...args: unknown[]) => mockRegister(...args),
  },
}));

import { ApiError } from '../api/client';

function deferred<T>() {
  let resolve!: (val: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function SessionProbe() {
  const { user, token, isLoading, sessionError, retrySession, login, register, logout } = useAuth();
  const [lastOutcome, setLastOutcome] = useState<string>('none');

  const runAction = (fn: () => Promise<unknown>) => {
    void fn()
      .then((res) => setLastOutcome(JSON.stringify(res)))
      .catch((err: unknown) =>
        setLastOutcome(`error:${err instanceof Error ? err.message : 'unknown'}`),
      );
  };

  return (
    <div>
      <span data-testid="loading">{String(isLoading)}</span>
      <span data-testid="token">{token ?? 'none'}</span>
      <span data-testid="user">{user ? user.email : 'none'}</span>
      <span data-testid="error">{sessionError ?? 'none'}</span>
      <span data-testid="outcome">{lastOutcome}</span>
      <button type="button" onClick={() => void retrySession()}>
        Retry Session
      </button>
      <button type="button" onClick={() => runAction(() => login('new@example.com', 'Password123!'))}>
        Trigger Login
      </button>
      <button
        type="button"
        onClick={() => runAction(() => login('second@example.com', 'Password123!'))}
      >
        Trigger Second Login
      </button>
      <button
        type="button"
        onClick={() => runAction(() => register('Reg User', 'reg@example.com', 'Password123!'))}
      >
        Trigger Register
      </button>
      <button type="button" onClick={logout}>
        Trigger Logout
      </button>
    </div>
  );
}

describe('AuthContext session restoration', () => {
  beforeEach(() => {
    mockGetMe.mockReset();
    mockLogin.mockReset();
    mockRegister.mockReset();
    localStorage.clear();
  });

  it('clears token on HTTP 401 unauthorized response', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'expired-jwt');
    mockGetMe.mockRejectedValueOnce(new ApiError(401, 'Authentication required'));

    render(
      <AuthProvider>
        <SessionProbe />
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(screen.getByTestId('token')).toHaveTextContent('none');
    expect(screen.getByTestId('user')).toHaveTextContent('none');
  });

  it('clears token when user record is deleted (404/401 deleted user)', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'deleted-user-jwt');
    mockGetMe.mockRejectedValueOnce(new ApiError(404, 'User not found'));

    render(
      <AuthProvider>
        <SessionProbe />
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(screen.getByTestId('token')).toHaveTextContent('none');
    expect(screen.getByTestId('user')).toHaveTextContent('none');
  });

  it('preserves token and exposes retryable sessionError on network error or HTTP 500', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'valid-jwt');
    mockGetMe
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(new ApiError(500, 'Internal server error'))
      .mockResolvedValueOnce({
        id: 'u1',
        email: 'maya@example.com',
        name: 'Maya',
        role: 'USER',
      });

    const user = userEvent.setup();
    render(
      <AuthProvider>
        <SessionProbe />
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBe('valid-jwt');
    expect(screen.getByTestId('token')).toHaveTextContent('valid-jwt');
    expect(screen.getByTestId('error')).not.toHaveTextContent('none');

    await user.click(screen.getByRole('button', { name: /retry session/i }));
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBe('valid-jwt');
    expect(screen.getByTestId('error')).not.toHaveTextContent('none');

    await user.click(screen.getByRole('button', { name: /retry session/i }));
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('maya@example.com'));
    expect(screen.getByTestId('error')).toHaveTextContent('none');
  });

  it('ignores old 401 restoration failure that resolves after a newer login', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'old-token');
    const oldGetMe = deferred<{ id: string; email: string; name: string; role: 'USER' }>();
    mockGetMe.mockReturnValueOnce(oldGetMe.promise);
    mockLogin.mockResolvedValueOnce({
      accessToken: 'new-token',
      user: { id: 'u2', email: 'new@example.com', name: 'New', role: 'USER' },
    });

    const user = userEvent.setup();
    render(
      <AuthProvider>
        <SessionProbe />
      </AuthProvider>,
    );

    await user.click(screen.getByRole('button', { name: /trigger login/i }));
    expect(screen.getByTestId('user')).toHaveTextContent('new@example.com');
    expect(screen.getByTestId('token')).toHaveTextContent('new-token');

    oldGetMe.reject(new ApiError(401, 'Old token expired'));
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));

    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBe('new-token');
    expect(screen.getByTestId('token')).toHaveTextContent('new-token');
    expect(screen.getByTestId('user')).toHaveTextContent('new@example.com');
  });

  it('ignores old successful restoration response that resolves after a newer login', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'old-token');
    const oldGetMe = deferred<{ id: string; email: string; name: string; role: 'USER' }>();
    mockGetMe.mockReturnValueOnce(oldGetMe.promise);
    mockLogin.mockResolvedValueOnce({
      accessToken: 'new-token',
      user: { id: 'u2', email: 'new@example.com', name: 'New', role: 'USER' },
    });

    const user = userEvent.setup();
    render(
      <AuthProvider>
        <SessionProbe />
      </AuthProvider>,
    );

    await user.click(screen.getByRole('button', { name: /trigger login/i }));
    expect(screen.getByTestId('user')).toHaveTextContent('new@example.com');

    oldGetMe.resolve({ id: 'u1', email: 'stale@example.com', name: 'Stale', role: 'USER' });
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));

    expect(screen.getByTestId('user')).toHaveTextContent('new@example.com');
    expect(screen.getByTestId('token')).toHaveTextContent('new-token');
  });

  it('ignores pending restoration outcome when logout runs in between', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'old-token');
    const pendingGetMe = deferred<{ id: string; email: string; name: string; role: 'USER' }>();
    mockGetMe.mockReturnValueOnce(pendingGetMe.promise);

    const user = userEvent.setup();
    render(
      <AuthProvider>
        <SessionProbe />
      </AuthProvider>,
    );

    await user.click(screen.getByRole('button', { name: /trigger logout/i }));
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();

    pendingGetMe.resolve({ id: 'u1', email: 'ghost@example.com', name: 'Ghost', role: 'USER' });
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));

    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(screen.getByTestId('user')).toHaveTextContent('none');
    expect(screen.getByTestId('token')).toHaveTextContent('none');
  });

  it('ensures latest restoration wins when multiple restoration attempts complete out of order', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'jwt-1');
    const first = deferred<{ id: string; email: string; name: string; role: 'USER' }>();
    const second = deferred<{ id: string; email: string; name: string; role: 'USER' }>();
    mockGetMe.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

    const user = userEvent.setup();
    render(
      <AuthProvider>
        <SessionProbe />
      </AuthProvider>,
    );

    await user.click(screen.getByRole('button', { name: /retry session/i }));

    second.resolve({ id: 'u-latest', email: 'latest@example.com', name: 'Latest', role: 'USER' });
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('latest@example.com'));

    first.resolve({ id: 'u-stale', email: 'stale@example.com', name: 'Stale', role: 'USER' });
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));

    expect(screen.getByTestId('user')).toHaveTextContent('latest@example.com');
  });

  it('ignores late login success when logout ran while login was pending', async () => {
    const loginDef = deferred<{ accessToken: string; user: { id: string; email: string; name: string; role: 'USER' } }>();
    mockLogin.mockReturnValueOnce(loginDef.promise);

    const user = userEvent.setup();
    render(
      <AuthProvider>
        <SessionProbe />
      </AuthProvider>,
    );

    await user.click(screen.getByRole('button', { name: /^trigger login$/i }));
    await user.click(screen.getByRole('button', { name: /trigger logout/i }));

    loginDef.resolve({
      accessToken: 'stale-login-jwt',
      user: { id: 'u1', email: 'new@example.com', name: 'New', role: 'USER' },
    });

    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(screen.getByTestId('token')).toHaveTextContent('none');
    expect(screen.getByTestId('user')).toHaveTextContent('none');
    expect(screen.getByTestId('outcome')).toHaveTextContent('"status":"superseded"');
  });

  it('ignores late registration success when logout ran while registration was pending', async () => {
    const regDef = deferred<{ accessToken: string; user: { id: string; email: string; name: string; role: 'USER' } }>();
    mockRegister.mockReturnValueOnce(regDef.promise);

    const user = userEvent.setup();
    render(
      <AuthProvider>
        <SessionProbe />
      </AuthProvider>,
    );

    await user.click(screen.getByRole('button', { name: /trigger register/i }));
    await user.click(screen.getByRole('button', { name: /trigger logout/i }));

    regDef.resolve({
      accessToken: 'stale-reg-jwt',
      user: { id: 'u-reg', email: 'reg@example.com', name: 'Reg User', role: 'USER' },
    });

    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(screen.getByTestId('token')).toHaveTextContent('none');
    expect(screen.getByTestId('user')).toHaveTextContent('none');
    expect(screen.getByTestId('outcome')).toHaveTextContent('"status":"superseded"');
  });

  it('keeps newer login session when two login requests resolve in reverse order', async () => {
    const firstLogin = deferred<{ accessToken: string; user: { id: string; email: string; name: string; role: 'USER' } }>();
    const secondLogin = deferred<{ accessToken: string; user: { id: string; email: string; name: string; role: 'USER' } }>();
    mockLogin.mockReturnValueOnce(firstLogin.promise).mockReturnValueOnce(secondLogin.promise);

    const user = userEvent.setup();
    render(
      <AuthProvider>
        <SessionProbe />
      </AuthProvider>,
    );

    await user.click(screen.getByRole('button', { name: /^trigger login$/i }));
    await user.click(screen.getByRole('button', { name: /trigger second login/i }));

    secondLogin.resolve({
      accessToken: 'second-jwt',
      user: { id: 'u2', email: 'second@example.com', name: 'Second', role: 'USER' },
    });
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('second@example.com'));

    firstLogin.resolve({
      accessToken: 'first-jwt',
      user: { id: 'u1', email: 'new@example.com', name: 'First', role: 'USER' },
    });

    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBe('second-jwt');
    expect(screen.getByTestId('token')).toHaveTextContent('second-jwt');
    expect(screen.getByTestId('user')).toHaveTextContent('second@example.com');
  });

  it('clears loading and offers retryable recovery if login fails while restoration is pending (RequireAuth not stuck)', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'old-token');
    const pendingGetMe = deferred<{ id: string; email: string; name: string; role: 'USER' }>();
    const pendingLogin = deferred<{ accessToken: string; user: { id: string; email: string; name: string; role: 'USER' } }>();
    mockGetMe.mockReturnValueOnce(pendingGetMe.promise);
    mockLogin.mockReturnValueOnce(pendingLogin.promise);

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/bookings']}>
        <AuthProvider>
          <SessionProbe />
          <Routes>
            <Route
              path="/bookings"
              element={
                <RequireAuth>
                  <div>Protected Bookings</div>
                </RequireAuth>
              }
            />
            <Route path="/login" element={<div>Login Route</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('loading')).toHaveTextContent('true');
    expect(screen.getByText(/checking session/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^trigger login$/i }));
    await act(async () => {
      pendingLogin.reject(new ApiError(401, 'Invalid credentials'));
    });

    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
    expect(screen.getByTestId('outcome')).toHaveTextContent('error:Invalid credentials');
    expect(screen.getByTestId('user')).toHaveTextContent('none');
    expect(screen.getByTestId('error')).not.toHaveTextContent('none');
    expect(screen.queryByText(/checking session/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry session check/i })).toBeInTheDocument();
  });

  it('clears loading and offers retryable recovery if registration fails while restoration is pending', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'old-token');
    const pendingGetMe = deferred<{ id: string; email: string; name: string; role: 'USER' }>();
    const pendingReg = deferred<{ accessToken: string; user: { id: string; email: string; name: string; role: 'USER' } }>();
    mockGetMe.mockReturnValueOnce(pendingGetMe.promise);
    mockRegister.mockReturnValueOnce(pendingReg.promise);

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/bookings']}>
        <AuthProvider>
          <SessionProbe />
          <Routes>
            <Route
              path="/bookings"
              element={
                <RequireAuth>
                  <div>Protected Bookings</div>
                </RequireAuth>
              }
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: /trigger register/i }));
    await act(async () => {
      pendingReg.reject(new ApiError(409, 'Email already in use'));
    });

    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
    expect(screen.getByTestId('outcome')).toHaveTextContent('error:Email already in use');
    expect(screen.getByTestId('user')).toHaveTextContent('none');
    expect(screen.queryByText(/checking session/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry session check/i })).toBeInTheDocument();
  });

  it('does not resurrect stale token if old restoration succeeds after failed login', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'old-token');
    const pendingGetMe = deferred<{ id: string; email: string; name: string; role: 'USER' }>();
    const pendingLogin = deferred<{ accessToken: string; user: { id: string; email: string; name: string; role: 'USER' } }>();
    mockGetMe.mockReturnValueOnce(pendingGetMe.promise);
    mockLogin.mockReturnValueOnce(pendingLogin.promise);

    const user = userEvent.setup();
    render(
      <AuthProvider>
        <SessionProbe />
      </AuthProvider>,
    );

    await user.click(screen.getByRole('button', { name: /^trigger login$/i }));
    await act(async () => {
      pendingLogin.reject(new ApiError(401, 'Bad password'));
    });
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));

    await act(async () => {
      pendingGetMe.resolve({ id: 'u-old', email: 'old@example.com', name: 'Old', role: 'USER' });
    });

    expect(screen.getByTestId('loading')).toHaveTextContent('false');
    expect(screen.getByTestId('user')).toHaveTextContent('none');
    expect(screen.getByTestId('error')).not.toHaveTextContent('none');
  });

  it('ignores late restoration failure after failed login without getting stuck or crashing', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'old-token');
    const pendingGetMe = deferred<{ id: string; email: string; name: string; role: 'USER' }>();
    const pendingLogin = deferred<{ accessToken: string; user: { id: string; email: string; name: string; role: 'USER' } }>();
    mockGetMe.mockReturnValueOnce(pendingGetMe.promise);
    mockLogin.mockReturnValueOnce(pendingLogin.promise);

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/bookings']}>
        <AuthProvider>
          <SessionProbe />
          <Routes>
            <Route
              path="/bookings"
              element={
                <RequireAuth>
                  <div>Protected Bookings</div>
                </RequireAuth>
              }
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: /^trigger login$/i }));
    await act(async () => {
      pendingLogin.reject(new ApiError(401, 'Bad password'));
    });
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));

    await act(async () => {
      pendingGetMe.reject(new ApiError(401, 'Stale restoration 401'));
    });

    expect(screen.getByTestId('loading')).toHaveTextContent('false');
    expect(screen.queryByText(/checking session/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry session check/i })).toBeInTheDocument();
  });
});
