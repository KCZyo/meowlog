// =====================================================================================
// frontend/src/pages/RegisterPage.jsx  (route "/register")
// -------------------------------------------------------------------------------------
// Registration, on its own page: its own welcome card and copy, the form, and a nudge
// back to sign-in. RegisterForm holds the fields and the validation messages. The API
// now answers {pending: true} with a 6-digit code e-mailed to the visitor, so the next
// stop is /verify-email - not the timeline.
// =====================================================================================

import { Link, useNavigate } from 'react-router-dom';
import RegisterForm from '../components/RegisterForm.jsx';
import { AuthCard, AuthHero, AuthSub, AuthFoot } from './SignInPage.jsx';

export default function RegisterPage({ onSignedIn }) {
  const navigate = useNavigate();

  return (
    <AuthCard>
      <AuthHero aria-hidden="true">🐱✨🧶</AuthHero>
      <h1 style={{ textAlign: 'center' }}>Join the timeline</h1>
      <AuthSub>
        One username, one email, one password - then the scratching post is yours. 🪮💤
      </AuthSub>

      <RegisterForm
        onSignedIn={(account) => {
          onSignedIn(account);
          navigate('/timeline', { replace: true });
        }}
        onPending={(email, message) => {
          navigate('/verify-email', { state: { email, message } });
        }}
      />

      <AuthFoot>
        Already have an account? <Link to="/signin">Sign in 🔑</Link> - the cats remember
        you.
      </AuthFoot>
    </AuthCard>
  );
}
