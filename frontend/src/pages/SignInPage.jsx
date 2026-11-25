// =====================================================================================
// frontend/src/pages/SignInPage.jsx  (route "/signin")
// -------------------------------------------------------------------------------------
// Sign-in, on its own page: a welcome card with its own copy, the form, and a friendly
// nudge towards registration. SignInForm does the work; once somebody is signed in we
// go back to wherever they were sent away from (usually the timeline).
// =====================================================================================

import { Link, useLocation, useNavigate } from 'react-router-dom';
import styled from '@emotion/styled';
import SignInForm from '../components/SignInForm.jsx';

export const AuthCard = styled.section`
  margin-top: 8px;
  padding: 26px var(--meow-gap) 22px;
  background: var(--meow-surface);
  border: 3px solid var(--meow-accent);
  border-radius: 18px;
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.12);
`;

export const AuthHero = styled.div`
  text-align: center;
  font-size: 2.4rem;
  line-height: 1.3;
`;

export const AuthSub = styled.p`
  text-align: center;
  color: var(--meow-muted);
  margin-top: 2px;
`;

export const AuthFoot = styled.p`
  margin: 16px 0 0;
  padding-top: 14px;
  border-top: 2px dashed var(--meow-line);
  text-align: center;
`;

export default function SignInPage({ onSignedIn }) {
  const navigate = useNavigate();
  const location = useLocation();
  // MePage remembers where the visitor was bounced from.
  const from = location.state?.from ?? '/';

  return (
    <AuthCard>
      <AuthHero aria-hidden="true">🐈🔑🐾</AuthHero>
      <h1 style={{ textAlign: 'center' }}>Welcome back!</h1>
      <AuthSub>
        The cats kept your seat warm. Sign in and meow away. 😸
      </AuthSub>

      <SignInForm
        onSignedIn={(account) => {
          onSignedIn(account);
          navigate(from, { replace: true });
        }}
      />

      <AuthFoot>
        First time here? <Link to="/register">Create an account 🧶</Link> - it only takes
        a moment. · <Link to="/forgot-password">Forgotten password? 📨</Link>
      </AuthFoot>
      <AuthFoot style={{ border: 'none', paddingTop: 0, fontSize: '0.9rem' }}>
        Demo accounts for a fresh database are listed on the{' '}
        <Link to="/about">About page 📋</Link>.
      </AuthFoot>
    </AuthCard>
  );
}
