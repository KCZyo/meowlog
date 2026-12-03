// =====================================================================================
// frontend/src/pages/SettingsPage.jsx  (route "/settings")
// -------------------------------------------------------------------------------------
// The signed-in account settings: who you are signed in as and a change-password form.
// Two proofs unlock the new password: the current one, and a 6-digit code the API
// e-mails to the account's own address (POST password/send-code). A stolen laptop with
// a live session still cannot take the account over silently.
// =====================================================================================

import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import styled from '@emotion/styled';
import StatusMessage from '../components/StatusMessage.jsx';
import { changePassword, sendPasswordCode, setTwoFactor } from '../api.js';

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

export default function SettingsPage({ user, sessionLoaded, onTwoFactorChanged }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [code, setCode] = useState('');
  const [problems, setProblems] = useState([]);
  const [done, setDone] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  // The two-factor switch mirrors the server flag (session GET carries twoFactor);
  // accounts seeded before migrate-v10 start off, every new signup starts on.
  const [twoFactor, setTwoFactorOn] = useState(Boolean(user && user.twoFactor));
  // Review 2026-12-03, task 1: useState only captures the value at first mount, so
  // opening /settings directly (user still null while the session is being read)
  // used to lock the switch to OFF even for two-factor accounts. Re-sync whenever
  // the account or its flag arrives/changes, and the App keeps the same flag in its
  // own user state via onTwoFactorChanged, so leaving and returning cannot revert.
  useEffect(() => {
    setTwoFactorOn(Boolean(user && user.twoFactor));
  }, [user?.id, user?.twoFactor]);
  const [twoFactorDone, setTwoFactorDone] = useState('');
  // Turning the factor OFF is a downgrade, so the API asks for the current
  // password the same way the change-password form does. This field only shows
  // while the factor is on, i.e. when the next click would switch it off.
  const [offPassword, setOffPassword] = useState('');

  async function toggleTwoFactor() {
    setProblems([]);
    setTwoFactorDone('');
    setBusy(true);
    try {
      const result = await setTwoFactor(!twoFactor, twoFactor ? offPassword : '');
      setTwoFactorOn(Boolean(result.twoFactor));
      // Keep App's copy of the account in step so a trip to /timeline and back
      // cannot show the stale flag (review 2026-12-03, task 1).
      onTwoFactorChanged?.(Boolean(result.twoFactor));
      setOffPassword('');
      setTwoFactorDone(
        result.twoFactor
          ? 'Two-factor sign-in is ON. Your next sign-in will need your password plus a 6-digit code from your e-mail.'
          : 'Two-factor sign-in is OFF. Sign-in is back to password only - anyone with the password gets in, so switching it back on is the safer choice.',
      );
    } catch (problem) {
      setProblems([problem.message]);
    } finally {
      setBusy(false);
    }
  }

  async function askForCode() {
    setProblems([]);
    setDone('');
    setBusy(true);
    try {
      const result = await sendPasswordCode();
      setNote(result.message || 'A 6-digit code is on its way to your address.');
    } catch (problem) {
      setProblems([problem.message]);
    } finally {
      setBusy(false);
    }
  }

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
    if (!/^\d{6}$/.test(code)) {
      found.push('Ask for a verification code and enter the 6 digits it e-mailed you.');
    }
    setProblems(found);
    setDone('');
    if (found.length > 0) {
      return;
    }

    setBusy(true);
    try {
      await changePassword(current, next, code);
      setDone('Your password has been changed. You are still signed in.');
      setCurrent('');
      setNext('');
      setRepeat('');
      setCode('');
      setNote('');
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

      <h2>Two-factor sign-in</h2>
      {twoFactorDone && <StatusMessage variant="info">{twoFactorDone}</StatusMessage>}
      <p>
        {twoFactor
          ? 'Two-factor sign-in is ON for this account: signing in needs the password AND a 6-digit code e-mailed to you. A stolen password alone would not open the account.'
          : 'Two-factor sign-in is OFF for this account: the password alone opens it. Newly created accounts start with it ON; accounts from before it existed (and the demo accounts, whose mailboxes are fake) start OFF and can switch it on here.'}
      </p>
      {/* Review 2026-12-01 follow-up: the password proof comes BEFORE the
          button (people were clicking the switch without seeing the field),
          and while the factor is on the button stays disabled until the
          field has something in it - an empty attempt would only answer the
          confusing "not your current password" error.
          Review 2026-12-03 task 1: the field now sits inside <Fields> like the
          change-password labels, so it stops stretching across the whole
          column and keeps its spacing above the switch button. */}
      {twoFactor && (
        <Fields>
          <Label>
            Confirm your current password to switch it OFF
            <Input
              type="password"
              value={offPassword}
              onChange={(event) => setOffPassword(event.target.value)}
              autoComplete="current-password"
            />
          </Label>
        </Fields>
      )}
      <Go type="button" onClick={toggleTwoFactor} disabled={busy || (twoFactor && offPassword === '')}>
        {busy ? 'Working…' : twoFactor ? 'Turn two-factor OFF' : 'Turn two-factor ON 🔑'}
      </Go>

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
      {note && <StatusMessage variant="info">{note}</StatusMessage>}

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
          <Label>
            6-digit verification code
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              placeholder="get one first"
              required
            />
          </Label>
        </Fields>

        <Go type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Change password'}
        </Go>{' '}
        <Go type="button" onClick={askForCode} disabled={busy} style={{ background: 'var(--meow-surface)', color: 'var(--meow-primary)' }}>
          E-mail me a code 📨
        </Go>
      </form>
    </section>
  );
}
