// =====================================================================================
// frontend/src/pages/WelcomePage.jsx  (route "/" while nobody is signed in)
// -------------------------------------------------------------------------------------
// The front door. Visitors who are not signed in see a welcome card and two big
// buttons; the timeline itself lives behind Sign in / Create account. The page links
// in the navigation still work, so nothing is ever unreachable - this is a gate to
// the app, not a locked door.
// =====================================================================================

import { Link } from 'react-router-dom';
import styled from '@emotion/styled';

const Card = styled.section`
  margin-top: 8px;
  padding: 30px var(--meow-gap) 26px;
  /* Soft pastel wash behind the welcome copy - the palette's own accent,
     faded out, rather than a new colour (design tokens stay in charge). */
  background: linear-gradient(165deg, var(--meow-chip) 0%, var(--meow-surface) 46%);
  border: 3px solid var(--meow-accent);
  border-radius: 18px;
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.12);
  text-align: center;
`;

const Hero = styled.div`
  font-size: 3rem;
  line-height: 1.25;
`;

const Buttons = styled.p`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
  margin: 18px 0 4px;
`;

const Big = styled(Link)`
  display: inline-block;
  padding: 11px 20px;
  border: 2px solid var(--meow-primary);
  border-radius: 999px;
  background: var(--meow-primary);
  color: var(--meow-on-primary);
  font-weight: 700;
  text-decoration: none;

  &:hover {
    background: var(--meow-accent);
    border-color: var(--meow-accent);
    color: var(--meow-text);
  }
`;

const Ghost = styled(Link)`
  display: inline-block;
  padding: 11px 20px;
  border-radius: 999px;
  border: 2px solid var(--meow-primary);
  color: var(--meow-text);
  font-weight: 700;
  text-decoration: none;

  &:hover {
    background: var(--meow-accent);
    border-color: var(--meow-accent);
    color: var(--meow-text);
  }
`;

const Facts = styled.ul`
  list-style: none;
  margin: 16px 0 0;
  padding: 0;
  display: grid;
  gap: 8px;
  color: var(--meow-muted);
  font-size: 0.95rem;
`;

export default function WelcomePage() {
  return (
    <Card>
      <Hero aria-hidden="true">🐈 🎈 🐾</Hero>
      <h1>Welcome to MeowLog</h1>
      <p>
        A tiny microblog for cats and cat people. Share one thought at a time - 280
        characters, emoji welcome. 🐱💬
      </p>

      <Buttons>
        <Big to="/signin">Sign in 🔑</Big>
        <Ghost to="/register">Create account 🐾</Ghost>
      </Buttons>

      <p>
        Sign in or create an account to post, then everything opens up. Not ready yet?
        Look around first with the menu above - the <Link to="/about">About page</Link>{' '}
        explains how MeowLog works. 🧭
      </p>

      <Facts>
        <li>🧶 One shared timeline - everyone meows in the same place.</li>
        <li>✏️ Edit or delete your own posts; the timeline order never jumps around.</li>
        <li>🛡️ A friendly moderator keeps the timeline cosy for everyone.</li>
      </Facts>
    </Card>
  );
}
