// =====================================================================================
// frontend/src/pages/VerifyEmailPage.jsx  (route "/verify-email")
// -------------------------------------------------------------------------------------
// The step between "Create account" and having one: register e-mailed a 6-digit code,
// and typing it here is what switches the account on. The API keeps the account
// unusable (login answers 403) until this happens, so proving the mailbox is really
// yours is the gate - a guessed or mistyped address simply never activates.
// =====================================================================================

import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import StatusMessage from '../components/StatusMessage.jsx';
import { AuthCard, AuthHero, AuthSub, AuthFoot } from './SignInPage.jsx';
import { resendCode, verifyEmail } from '../api.js';

import styled from '@emotion/styled';

const Row = styled.div`
  display: grid;
  gap: 12px;
  margin-bottom: 14px;
  max-width: 24rem;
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

const Ghost = styled(Go)`
  background: var(--meow-surface);
  color: var(--meow-primary);
`;

export default function VerifyEmailPage({ onSignedIn }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState(location.state?.email ?? '');
  const [code, setCode] = useState('');
  const [problems, setProblems] = useState([]);
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setProblems([]);
    setDone('');
    if (!/^\d{6}$/.test(code)) {
      setProblems(['The code is the 6 digits from the e-mail, for example 407193.']);
      return;
    }
    setBusy(true);
    try {
      const result = await verifyEmail(email, code);
      if (result.user) {
        // The API signs the freshly confirmed visitor in - go straight to the
        // timeline instead of leaving them at the confirmation page.
        onSignedIn?.(result.user);
        navigate('/timeline', { replace: true });
        return;
      }
      setDone(result.message || 'Address confirmed. You can sign in now.');
      setCode('');
    } catch (problem) {
      setProblems([problem.message]);
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setProblems([]);
    setBusy(true);
    try {
      const result = await resendCode(email);
      setDone(result.message || 'A fresh code is on its way.');
    } catch (problem) {
      setProblems([problem.message]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard>
      <AuthHero aria-hidden="true">📨🔢🐾</AuthHero>
      <h1 style={{ textAlign: 'center' }}>One step more</h1>
      <AuthSub>
        We e-mailed a 6-digit code to prove the mailbox is yours. Type it in and the
        account opens.
      </AuthSub>

      {problems.length > 0 && (
        <StatusMessage variant="error">
          <ul>
            {problems.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </StatusMessage>
      )}
      {done && <StatusMessage variant="info">{done}</StatusMessage>}

      <form onSubmit={submit}>
        <Row>
          <Label>
            Email address
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </Label>
          <Label>
            6-digit code
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="407193"
              required
            />
          </Label>
        </Row>
        <Go type="submit" disabled={busy}>
          {busy ? 'Checking…' : 'Confirm my email ✅'}
        </Go>{' '}
        <Ghost type="button" onClick={resend} disabled={busy}>
          Send another code 📨
        </Ghost>
      </form>

      <AuthFoot>
        Trouble with the code? <Link to="/signin">Sign in 🔑</Link> or start a
        <Link to="/register"> new account 🧶</Link>.
      </AuthFoot>
    </AuthCard>
  );
}
