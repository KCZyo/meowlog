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
import { keyframes } from '@emotion/react';

const Card = styled.section`
  position: relative;
  overflow: hidden; /* the drifting shapes stay inside the card */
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
  /* The cat balloons bounce in when the door opens - sets the tone. */
  animation: meow-hero-pop 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) backwards;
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

/* Decorative background: three soft shapes in the palette's own tokens,
   slowly drifting (meow-float, alternating, 14-20s - deliberately dreamy:
   the owner asked for slower, longer travel, so the shapes now take ~30s
   for a full there-and-back and cross 42px each way).
   Pure transform + opacity, aria-hidden, and the global reduced-motion rule
   flattens them. They sit behind the copy, never steal a click. */
// The tilted square needs its rotation baked INTO the keyframes: a CSS
// animation replaces the element's own transform outright, so a plain
// `transform: rotate(14deg)` on the element would be lost mid-animation.
const driftTilted = keyframes`
  from { transform: translateY(6px) rotate(14deg); }
  to   { transform: translateY(-36px) rotate(14deg); }
`;

const Drift = styled.span`
  position: absolute;
  z-index: 0;
  pointer-events: none;
  opacity: 0.5;
  animation: meow-float ${(props) => props.$seconds ?? 7}s ease-in-out ${(props) => props.$delay ?? 0}s infinite alternate;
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
      <Drift
        $seconds={17}
        aria-hidden="true"
        css={{
          top: '-30px',
          right: '-26px',
          width: '120px',
          height: '120px',
          borderRadius: '50%',
          background: 'var(--meow-chip)',
        }}
      />
      <Drift
        $seconds={14}
        $delay={1.2}
        aria-hidden="true"
        css={{
          bottom: '-34px',
          left: '-20px',
          width: '96px',
          height: '96px',
          borderRadius: '50%',
          background: 'var(--meow-hover)',
        }}
      />
      <Drift
        $seconds={20}
        $delay={2.4}
        aria-hidden="true"
        css={{
          top: '38%',
          left: '-18px',
          width: '64px',
          height: '64px',
          animationName: driftTilted,
          borderRadius: '18px',
          background: 'color-mix(in srgb, var(--meow-accent) 18%, transparent)',
        }}
      />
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
