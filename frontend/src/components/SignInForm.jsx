// =====================================================================================
// frontend/src/components/SignInForm.jsx
// -------------------------------------------------------------------------------------
// The sign-in form. It checks the same basics the API checks (so feedback is instant),
// then shows whatever the API answers. The typed text is never cleared by an error.
// =====================================================================================

// Two-factor accounts (v10) add a second step: the password only starts the flow, the
// session opens after the e-mailed 6-digit code is redeemed through verifyTwoFactor.
// =====================================================================================

import { useState } from 'react';
import { Link } from 'react-router-dom';
import styled from '@emotion/styled';
import StatusMessage from './StatusMessage.jsx';
import { login, verifyTwoFactor } from '../api.js';

const Fields = styled.div`
  display: grid;
  gap: 12px;
  margin-bottom: 14px;
`;

const Label = styled.label`
  display: grid;
  gap: 4px;
  font-weight: 600;
`;

const Input = styled.input`
  padding: 10px 12px;
  border: 2px solid var(--meow-line);
  border-radius: var(--meow-radius);
  background: var(--meow-surface);

  &:hover {
    border-color: var(--meow-accent);
  }
`;

const Go = styled.button`
  background: var(--meow-primary);
  color: var(--meow-on-primary);
  border: 2px solid var(--meow-primary);
  border-radius: 8px;
  padding: 9px 16px;
  font: inherit;
  cursor: pointer;

  &:disabled {
    background: var(--meow-muted);
    border-color: var(--meow-muted);
    cursor: not-allowed;
  }
`;

export default function SignInForm({ onSignedIn }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [twoFactorStep, setTwoFactorStep] = useState(false);
  const [note, setNote] = useState('');
  const [problems, setProblems] = useState([]);
  const [busy, setBusy] = useState(false);

  // Step 1: password. A two-factor account answers twoFactorRequired instead of a
  // session; everything else behaves exactly as before.
  async function submit(event) {
    event.preventDefault();
    const found = [];
    if (email.trim() === '' || password === '') {
      found.push('Please fill in both your email address and your password.');
    }
    setProblems(found);
    if (found.length > 0) {
      return;
    }

    setBusy(true);
    try {
      const result = await login(email, password);
      if (result.twoFactorRequired === true) {
        setTwoFactorStep(true);
        setNote(result.message || 'A 6-digit sign-in code is on its way to your address.');
      } else {
        onSignedIn(result.user);
      }
    } catch (problem) {
      setProblems([problem.message]);
    } finally {
      setBusy(false);
    }
  }

  // Step 2: the 6-digit code. Wrong codes keep the typed digits (same rule as step 1).
  async function submitCode(event) {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) {
      setProblems(['Enter the 6-digit code from the e-mail.']);
      return;
    }
    setProblems([]);
    setBusy(true);
    try {
      const result = await verifyTwoFactor(email, code);
      onSignedIn(result.user);
    } catch (problem) {
      setProblems([problem.message]);
    } finally {
      setBusy(false);
    }
  }

  // "Send a new code" simply runs the password step again: the server replaces the
  // older code with the fresh one (and its own resend limit stops mail-bombing).
  async function resendSignInCode() {
    setProblems([]);
    setBusy(true);
    try {
      const result = await login(email, password);
      setNote(result.message || 'A fresh 6-digit code is on its way.');
      setCode('');
    } catch (problem) {
      setProblems([problem.message]);
    } finally {
      setBusy(false);
    }
  }

  if (twoFactorStep) {
    return (
      <form onSubmit={submitCode}>
        {problems.length > 0 && (
          <StatusMessage variant="error">
            <ul>
              {problems.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </StatusMessage>
        )}
        {note && <StatusMessage variant="info">{note}</StatusMessage>}

        <Fields>
          <Label>
            6-digit sign-in code
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="from the e-mail"
              required
            />
          </Label>
        </Fields>

        <Go type="submit" disabled={busy}>
          {busy ? 'Checking…' : 'Verify code'}
        </Go>{' '}
        <Go
          type="button"
          onClick={resendSignInCode}
          disabled={busy}
          style={{ background: 'var(--meow-surface)', color: 'var(--meow-primary)' }}
        >
          Send a new code
        </Go>

        <p>
          <button type="button" onClick={() => { setTwoFactorStep(false); setCode(''); setProblems([]); }}>
            Back to password sign-in
          </button>
        </p>
      </form>
    );
  }

  return (
    <form onSubmit={submit}>
      {problems.length > 0 && (
        <StatusMessage variant="error">
          <ul>
            {problems.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </StatusMessage>
      )}

      <Fields>
        <Label>
          Email address
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </Label>
        <Label>
          Password
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </Label>
      </Fields>

      <Go type="submit" disabled={busy}>
        {busy ? 'Signing in…' : 'Sign in 🐾'}
      </Go>

      <p>
        No account yet? <Link to="/register">Create one here</Link>.
      </p>
    </form>
  );
}
