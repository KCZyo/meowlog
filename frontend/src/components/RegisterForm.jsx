// =====================================================================================
// frontend/src/components/RegisterForm.jsx
// -------------------------------------------------------------------------------------
// Registration. The three client-side rules mirror api/src/validation.php exactly, so
// the same sentence appears whether the browser or the server catches the problem.
// A rejected attempt keeps everything the visitor typed. Since the e-mail confirmation
// feature, the API does NOT sign the newcomer in: it answers {pending, email, message}
// and the page walks the visitor to /verify-email to type the 6-digit code.
// =====================================================================================

import { useState } from 'react';
import { Link } from 'react-router-dom';
import styled from '@emotion/styled';
import StatusMessage from './StatusMessage.jsx';
import { register } from '../api.js';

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

const Help = styled.span`
  font-weight: 400;
  font-size: 0.85rem;
  color: var(--meow-muted);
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

export default function RegisterForm({ onSignedIn, onPending }) {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [problems, setProblems] = useState([]);
  const [busy, setBusy] = useState(false);

  /** Client-side copy of the server rules, checked before the request goes out. */
  function findProblems() {
    const found = [];
    if (!/^[a-zA-Z0-9_]{3,30}$/.test(username)) {
      found.push('Username must be 3-30 characters using letters, numbers or underscore only.');
    }
    if (email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      found.push('Please enter a valid email address.');
    }
    if (password.length < 8) {
      found.push('Password must be at least 8 characters.');
    }
    if (password.length > 72) {
      found.push('Password must be 72 characters or fewer.');
    }
    return found;
  }

  async function submit(event) {
    event.preventDefault();
    const found = findProblems();
    setProblems(found);
    if (found.length > 0) {
      return;
    }

    setBusy(true);
    try {
      const result = await register(username, email, password);
      if (result.pending) {
        onPending(result.email, result.message);
        return;
      }
      onSignedIn(result.user); // (kept for the unlikely case the server has mail off)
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
          Username
          <Help>3-30 characters: letters, numbers or underscore</Help>
          <Input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        </Label>
        <Label>
          Email address
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </Label>
        <Label>
          Password
          <Help>8-72 characters</Help>
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            required
          />
        </Label>
      </Fields>

      <Go type="submit" disabled={busy}>
        {busy ? 'Creating account…' : 'Create account 🎈'}
      </Go>

      <p>
        Already registered? <Link to="/signin">Sign in</Link>.
      </p>
    </form>
  );
}
