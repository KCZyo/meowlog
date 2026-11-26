// =====================================================================================
// frontend/src/components/SignInForm.jsx
// -------------------------------------------------------------------------------------
// The sign-in form. It checks the same basics the API checks (so feedback is instant),
// then shows whatever the API answers. The typed text is never cleared by an error.
// =====================================================================================

import { useState } from 'react';
import { Link } from 'react-router-dom';
import styled from '@emotion/styled';
import StatusMessage from './StatusMessage.jsx';
import { login } from '../api.js';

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
  const [problems, setProblems] = useState([]);
  const [busy, setBusy] = useState(false);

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
      onSignedIn(result.user);
    } catch (problem) {
      setProblems([problem.message]);
    } finally {
      setBusy(false);
    }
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
