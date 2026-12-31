import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignInPage } from './SignInPage';

// The real auth client against a fake Auth server, because the bug is in how
// the page reads the client's errors and its saved session.
interface Factor {
  id: string;
  factor_type: 'totp';
  status: 'verified' | 'unverified';
}
let factors: Factor[];
let enrolments: number;
let session: 'active' | 'revoked';
let revokeOnSignIn: boolean;
let online: boolean;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const refuse = (status: number, code: string, msg: string) =>
  json(status, { code: status, error_code: code, msg });

const user = () => ({ id: 'owner', email: 'user@example.com', factors });
function tokens(aal: 'aal1' | 'aal2') {
  const encode = (value: object) =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return {
    access_token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: 'owner', aal, exp })}.c2ln`,
    refresh_token: 'refresh',
    token_type: 'bearer',
    expires_in: 3600,
    user: user(),
  };
}

async function authServer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (!online) throw new TypeError('Failed to fetch');
  const path = new URL(String(input)).pathname.replace('/auth/v1', '');
  const body = init?.body ? JSON.parse(String(init.body)) : {};

  if (path === '/token') {
    if (body.password !== 'correct') {
      return refuse(400, 'invalid_credentials', 'Invalid login credentials');
    }
    session = revokeOnSignIn ? 'revoked' : 'active';
    return json(200, tokens('aal1'));
  }
  // Without a session the client sends the anon key in place of a user's token.
  if (new Headers(init?.headers).get('Authorization') === 'Bearer anon-key') {
    return refuse(403, 'bad_jwt', 'invalid claim: missing sub claim');
  }
  if (session === 'revoked') {
    return refuse(403, 'session_not_found', 'Session from session_id claim in JWT does not exist');
  }
  if (path === '/user') return json(200, user());
  if (path === '/factors') {
    enrolments += 1;
    const id = `factor-${enrolments}`;
    factors = [...factors, { id, factor_type: 'totp', status: 'unverified' }];
    return json(200, { id, type: 'totp', totp: { qr_code: '<svg/>', secret: `KEY${enrolments}` } });
  }
  if (path.endsWith('/challenge')) return json(200, { id: 'challenge', type: 'totp' });
  if (path.endsWith('/verify')) {
    if (body.code !== '123456') {
      return refuse(422, 'mfa_verification_failed', 'Invalid TOTP code entered');
    }
    return json(200, tokens('aal2'));
  }
  if (init?.method === 'DELETE') {
    factors = factors.filter((factor) => !path.endsWith(factor.id));
    return json(200, {});
  }
  throw new Error(`Unexpected request: ${path}`);
}

const verifiedFactor: Factor = { id: 'main', factor_type: 'totp', status: 'verified' };

function renderPage() {
  render(
    <MemoryRouter initialEntries={['/sign-in']}>
      <Routes>
        <Route path="/sign-in" element={<SignInPage />} />
        <Route path="/" element={<p>Home</p>} />
      </Routes>
    </MemoryRouter>,
  );
}
async function signIn(password = 'correct') {
  fireEvent.change(await screen.findByLabelText('Email'), {
    target: { value: 'user@example.com' },
  });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}
async function enterCode(code: string) {
  fireEvent.change(await screen.findByLabelText('Authentication code'), {
    target: { value: code },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
}
async function expectToSignInAgain() {
  // The message first: the password form is also what was there before signing in.
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Your session has ended. Sign in again.',
  );
  expect(screen.getByLabelText('Password')).toBeInTheDocument();
  expect(screen.queryByLabelText('Authentication code')).not.toBeInTheDocument();
}

beforeEach(() => {
  localStorage.clear();
  factors = [];
  enrolments = 0;
  session = 'active';
  revokeOnSignIn = false;
  online = true;
  vi.stubEnv('VITE_SUPABASE_URL', 'https://project.example.com');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
  vi.stubGlobal('fetch', authServer);
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('SignInPage', () => {
  it('returns to the password form when the session has gone as authenticator setup starts', async () => {
    revokeOnSignIn = true;
    renderPage();
    await signIn();

    await expectToSignInAgain();
  });

  it('returns to the password form when the session goes while verifying a setup code', async () => {
    renderPage();
    await signIn();
    await screen.findByText('KEY1');
    session = 'revoked';
    await enterCode('123456');

    await expectToSignInAgain();
  });

  it('returns to the password form when the session goes while verifying a sign-in code', async () => {
    factors = [verifiedFactor];
    renderPage();
    await signIn();
    await screen.findByLabelText('Authentication code');
    session = 'revoked';
    await enterCode('123456');

    await expectToSignInAgain();
  });

  it('starts a fresh authenticator setup after signing in again', async () => {
    renderPage();
    await signIn();
    await screen.findByText('KEY1');
    session = 'revoked';
    await enterCode('123456');
    await expectToSignInAgain();

    await signIn();
    expect(await screen.findByText('KEY2')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(factors.map((factor) => factor.id)).toEqual(['factor-2']);

    await enterCode('123456');
    expect(await screen.findByText('Home')).toBeInTheDocument();
  });

  it.each([
    ['setup', []],
    ['sign-in', [verifiedFactor]],
  ])('shows the error for a wrong %s code and stays on the step', async (_step, existing) => {
    factors = existing;
    renderPage();
    await signIn();
    await enterCode('000000');

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid TOTP code entered');
    expect(screen.getByLabelText('Authentication code')).toBeInTheDocument();
  });

  it.each([
    ['setup', []],
    ['sign-in', [verifiedFactor]],
  ])('stays on the %s code step when the connection is lost', async (_step, existing) => {
    factors = existing;
    renderPage();
    await signIn();
    await screen.findByLabelText('Authentication code');
    online = false;
    await enterCode('123456');

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to fetch');
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();

    // Still signed in: the same code works once the connection is back.
    online = true;
    await enterCode('123456');
    expect(await screen.findByText('Home')).toBeInTheDocument();
  });

  it('shows the error for a wrong password', async () => {
    renderPage();
    await signIn('wrong');

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid login credentials');
  });
});
