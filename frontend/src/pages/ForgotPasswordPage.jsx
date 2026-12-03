// =====================================================================================
// frontend/src/pages/ForgotPasswordPage.jsx  (route "/forgot-password")
// -------------------------------------------------------------------------------------
// The public starting point of the password-reset flow: one e-mail field, and the
// answer is deliberately the same sentence whether or not the address is registered
// (the API never confirms which accounts exist, and neither does this page).
// =====================================================================================

import { useState } from 'react';
import { Link } from 'react-router-dom';
import StatusMessage from '../components/StatusMessage.jsx';
import { requestPasswordReset } from '../api.js';
import { AuthCard, AuthHero, AuthSub, AuthFoot } from './SignInPage.jsx';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState(null); // the address once asked - shows the message
  const [error, setError] = useState('');
  const [noticeText, setNoticeText] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (busy || email.trim() === '') return;
    setBusy(true);
    setError('');
    try {
      const answer = await requestPasswordReset(email.trim());
      setSentTo(email.trim());
      setNoticeText(answer.message);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard>
      <AuthHero aria-hidden="true">🐈💌🐾</AuthHero>
      <h1 style={{ textAlign: 'center' }}>Forgotten password?</h1>
      <AuthSub>Type the e-mail your account uses - a one-hour link will be sent to it.</AuthSub>

      {sentTo !== null ? (
        <StatusMessage variant="info">{noticeText}</StatusMessage>
      ) : (
        <>
          {error && <StatusMessage variant="error">{error}</StatusMessage>}
          <form onSubmit={submit} style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              // Review 2026-12-03, task 2: every other form labels its fields;
              // a placeholder alone is not read out by screen readers.
              aria-label="Email address"
              required
              style={{ flex: 1, padding: '9px 12px', border: '2px solid var(--meow-line)', borderRadius: 'var(--meow-radius)' }}
            />
            <button
              type="submit"
              disabled={busy || email.trim() === ''}
              style={{ padding: '9px 14px', border: '2px solid var(--meow-primary)', borderRadius: 'var(--meow-radius)', background: 'var(--meow-primary)', color: 'var(--meow-on-primary)', fontWeight: 600, cursor: 'pointer' }}
            >
              {busy ? 'Sending…' : 'Send reset link'}
            </button>
          </form>
        </>
      )}

      <AuthFoot>
        Remembered it after all? <Link to="/signin">Back to sign in 🐾</Link>
      </AuthFoot>
    </AuthCard>
  );
}
