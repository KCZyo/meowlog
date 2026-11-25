// =====================================================================================
// frontend/src/pages/SettingsPage.jsx  (route "/settings")
// -------------------------------------------------------------------------------------
// The signed-in account settings: who you are signed in as and a change-password form.
// The API checks the current password before accepting a new one, and an anonymous
// visitor is sent to the sign-in page.
// =====================================================================================

import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import styled from '@emotion/styled';
import StatusMessage from '../components/StatusMessage.jsx';
import { changePassword } from '../api.js';

const Fields = styled.div`
  display: grid;
  gap: 12px;
  margin-bottom: 14px;
  max-width: 26rem;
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
  color: #fff8e7;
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

export default function SettingsPage({ user, sessionLoaded }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [problems, setProblems] = useState([]);
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  if (!sessionLoaded) {
    return (
      <section>
        <h1>Settings</h1>
        <StatusMessage variant="loading">Checking your session…</StatusMessage>
      </section>
    );
  }

  if (!user) {
    return <Navigate to="/signin" state={{ from: '/settings' }} replace />;
  }

  async function submit(event) {
    event.preventDefault();
    const found = [];
    if (current === '') {
      found.push('Please enter your current password.');
    }
    if (next.length < 8) {
      found.push('The new password must be at least 8 characters.');
    }
    if (next.length > 72) {
      found.push('The new password must be 72 characters or fewer.');
    }
    if (next !== repeat) {
      found.push('The two new passwords do not match.');
    }
    setProblems(found);
    setDone('');
    if (found.length > 0) {
      return;
    }

    setBusy(true);
    try {
      await changePassword(current, next);
      setDone('Your password has been changed. You are still signed in.');
      setCurrent('');
      setNext('');
      setRepeat('');
    } catch (problem) {
      setProblems([problem.message]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h1>Settings</h1>
      <p>
        Signed in as <strong>@{user.username}</strong>.
      </p>

      <h2>Change password</h2>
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
        <Fields>
          <Label>
            Current password
            <Input
              type="password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              autoComplete="current-password"
              required
            />
          </Label>
          <Label>
            New password
            <Input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required />
          </Label>
          <Label>
            Repeat the new password
            <Input type="password" value={repeat} onChange={(e) => setRepeat(e.target.value)} autoComplete="new-password" required />
          </Label>
        </Fields>

        <Go type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Change password'}
        </Go>
      </form>
    </section>
  );
}
