import { useState, type FormEvent } from 'react';
import Dashboard from './Dashboard';
import { checkWebsite, loginStudio } from './api';
import type { Role } from './types';

const URL_KEY = 'munchly_studio_site';
const AUTH_KEY = 'munchly_studio_auth';
const DEFAULT_URL = 'https://munchly-delivery.vercel.app';

type Auth = { role: Role; password: string };

function loadAuth(): Auth | null {
  try {
    const raw = window.sessionStorage.getItem(AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Auth>;
    if ((parsed.role === 'owner' || parsed.role === 'staff') && typeof parsed.password === 'string') {
      return { role: parsed.role, password: parsed.password };
    }
  } catch {
    // Ignore broken storage data.
  }
  return null;
}

function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">M</span>
      <div className="brand-text">
        <strong>Munchly Insights</strong>
        <span>Connected to Munchly Studio</span>
      </div>
    </div>
  );
}

function ConnectScreen({ initialUrl, onConnected }: { initialUrl: string; onConnected: (url: string) => void }) {
  const [value, setValue] = useState(initialUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const baseUrl = await checkWebsite(value);
      onConnected(baseUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not connect to that website.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-wrap">
        <Brand />
        <form className="auth-card" onSubmit={submit}>
          <span className="step-tag">Step 1 of 2</span>
          <h1>Which website do you want to see?</h1>
          <p className="lead">
            Enter the link of your Munchly website. Any link from your Vercel team works. This dashboard reads
            its orders, visitors, sign-ins and revenue.
          </p>
          <label className="field">
            <span>Website URL</span>
            <input
              type="text"
              inputMode="url"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder={DEFAULT_URL}
              autoFocus
              spellCheck={false}
              autoCapitalize="none"
              required
            />
          </label>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          <button className="btn primary wide" type="submit" disabled={busy}>
            {busy ? 'Checking website…' : 'Connect website'}
          </button>
          <p className="fine-print">
            Use any link from your Vercel team, for example munchly-delivery.vercel.app or a preview link.
          </p>
        </form>
      </div>
    </div>
  );
}

function SignInScreen({
  baseUrl,
  onSignedIn,
  onChangeWebsite,
}: {
  baseUrl: string;
  onSignedIn: (auth: Auth) => void;
  onChangeWebsite: () => void;
}) {
  const [step, setStep] = useState<'start' | 'choose' | 'password'>('start');
  const [role, setRole] = useState<Role | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function pick(nextRole: Role) {
    setRole(nextRole);
    setPassword('');
    setError('');
    setStep('password');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!role || busy) return;
    setBusy(true);
    setError('');
    try {
      await loginStudio(baseUrl, role, password);
      onSignedIn({ role, password: password.trim() });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-wrap">
        <Brand />
        <div className="auth-card">
          <span className="step-tag">Step 2 of 2</span>

          {step === 'start' && (
            <>
              <span className="lock" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <rect x="5" y="11" width="14" height="10" rx="2" />
                  <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                </svg>
              </span>
              <h1>Sign in to continue</h1>
              <p className="lead">Orders, visitors, logins and revenue for your website in one place.</p>
              <button className="btn primary wide" type="button" onClick={() => setStep('choose')}>
                Sign in
              </button>
            </>
          )}

          {step === 'choose' && (
            <>
              <h1>How do you want to sign in?</h1>
              <p className="lead">Demo sign-in. Choose your role.</p>
              <div className="role-list">
                <button className="role-card" type="button" onClick={() => pick('owner')}>
                  <span className="role-icon owner">O</span>
                  <span>
                    <strong>Sign in as Owner</strong>
                    <small>See orders, visitors, logins, locations and revenue.</small>
                  </span>
                  <span className="role-arrow" aria-hidden="true">
                    →
                  </span>
                </button>
                <button className="role-card" type="button" onClick={() => pick('staff')}>
                  <span className="role-icon staff">S</span>
                  <span>
                    <strong>Sign in as Staff</strong>
                    <small>See orders only.</small>
                  </span>
                  <span className="role-arrow" aria-hidden="true">
                    →
                  </span>
                </button>
              </div>
              <div className="back-line">
                <button className="link-btn" type="button" onClick={() => setStep('start')}>
                  ← Back
                </button>
              </div>
            </>
          )}

          {step === 'password' && role && (
            <form className="form-stack" onSubmit={submit}>
              <h1>Sign in as {role === 'owner' ? 'Owner' : 'Staff'}</h1>
              <p className="lead">
                {role === 'owner'
                  ? 'Owner view shows orders, visitors, logins, locations and revenue.'
                  : 'Staff view shows orders only.'}
              </p>
              <label className="field">
                <span>Password</span>
                <input type="text" name="username" value={role} autoComplete="username" readOnly hidden />
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter password"
                  autoFocus
                  autoComplete="current-password"
                  required
                />
              </label>
              <p className="hint">
                Demo password: <code>hello</code>
              </p>
              {error && (
                <div className="form-error" role="alert">
                  {error}
                </div>
              )}
              <button className="btn primary wide" type="submit" disabled={busy}>
                {busy ? 'Signing in…' : 'Sign in'}
              </button>
              <div className="back-line">
                <button
                  className="link-btn"
                  type="button"
                  onClick={() => {
                    setStep('choose');
                    setError('');
                  }}
                >
                  ← Back
                </button>
              </div>
            </form>
          )}
        </div>
        <div className="site-line">
          Connected website: <strong>{baseUrl.replace(/^https?:\/\//, '')}</strong>{' '}
          <button className="link-btn" type="button" onClick={onChangeWebsite}>
            Change
          </button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [baseUrl, setBaseUrl] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(URL_KEY);
    } catch {
      return null;
    }
  });
  const [auth, setAuth] = useState<Auth | null>(() => loadAuth());

  function connected(url: string) {
    try {
      window.localStorage.setItem(URL_KEY, url);
    } catch {
      // Storage can be blocked in private mode. The app still works for this visit.
    }
    setBaseUrl(url);
  }

  function signedIn(next: Auth) {
    try {
      window.sessionStorage.setItem(AUTH_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors.
    }
    setAuth(next);
  }

  function signOut() {
    try {
      window.sessionStorage.removeItem(AUTH_KEY);
    } catch {
      // Ignore storage errors.
    }
    setAuth(null);
  }

  function changeWebsite() {
    try {
      window.localStorage.removeItem(URL_KEY);
      window.sessionStorage.removeItem(AUTH_KEY);
    } catch {
      // Ignore storage errors.
    }
    setAuth(null);
    setBaseUrl(null);
  }

  if (!baseUrl) {
    return <ConnectScreen initialUrl={DEFAULT_URL} onConnected={connected} />;
  }

  if (!auth) {
    return <SignInScreen baseUrl={baseUrl} onSignedIn={signedIn} onChangeWebsite={changeWebsite} />;
  }

  return (
    <Dashboard
      baseUrl={baseUrl}
      role={auth.role}
      password={auth.password}
      onSignOut={signOut}
      onChangeWebsite={changeWebsite}
    />
  );
}
