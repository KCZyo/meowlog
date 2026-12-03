// =====================================================================================
// frontend/src/pages/ResetPasswordPage.jsx  (route "/reset-password?token=...")
// -------------------------------------------------------------------------------------
// The second half of the e-mail flow: the link lands here with the one-time token in
// the query string, this page asks for the new password once and redeems the token.
// A used-up or expired token simply comes back as an error and points at /forgot-password.
// =====================================================================================

import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import StatusMessage from '../components/StatusMessage.jsx';
import { completePasswordReset } from '../api.js';
import { AuthCard, AuthHero, AuthSub, AuthFoot } from './SignInPage.jsx';
import { MIN_PASSWORD_LENGTH } from '../constants.js';

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';

  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (password !== again) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await completePasswordReset(token, password);
      setDone(true);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  const fieldStyle = { width: '100%', padding: '9px 12px', border: '2px solid var(--meow-line)', borderRadius: 'var(--meow-radius)', marginTop: 8 };

  return (
    <AuthCard>
      <AuthHero aria-hidden="true">🐈🔓🐾</AuthHero>
      <h1 style={{ textAlign: 'center' }}>Choose a new password</h1>

      {token === '' && (
        <StatusMessage variant="error">This link looks incomplete - please request a fresh one.</StatusMessage>
      )}

      {done ? (
        <StatusMessage variant="info">
          New password saved. <Link to="/signin">Sign in with it 🐾</Link>
        </StatusMessage>
      ) : token !== '' && (
        <>
          <AuthSub>At least {MIN_PASSWORD_LENGTH} characters - the cats check it twice.</AuthSub>
          {error && <StatusMessage variant="error">{error}</StatusMessage>}
          <form onSubmit={submit}>
            {/* Review 2026-12-03, task 2: labelled for assistive tech like every
                other form on the site - a placeholder alone is not announced. */}
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                   aria-label="New password"
                   placeholder="New password" autoComplete="new-password" style={fieldStyle} required />
            <input type="password" value={again} onChange={(e) => setAgain(e.target.value)}
                   aria-label="Repeat new password"
                   placeholder="Repeat it" autoComplete="new-password" style={fieldStyle} required />
            <button type="submit" disabled={busy || password.length < MIN_PASSWORD_LENGTH}
                    style={{ marginTop: 12, padding: '9px 14px', border: '2px solid var(--meow-primary)', borderRadius: 'var(--meow-radius)', background: 'var(--meow-primary)', color: 'var(--meow-on-primary)', fontWeight: 600, cursor: 'pointer' }}>
              {busy ? 'Saving…' : 'Save new password'}
            </button>
          </form>
        </>
      )}

      <AuthFoot>
        Link expired? <Link to="/forgot-password">Request a new one 📨</Link>
      </AuthFoot>
    </AuthCard>
  );
}
