// =====================================================================================
// frontend/src/pages/CatPage.jsx  (route "/cats")
// -------------------------------------------------------------------------------------
// The one page with nothing on it. No posts, no profile, no data - just a cat that
// wanders, sits, naps and grooms itself, and answers when you click it. It is a calm
// counterweight to the feed: the same palette, the same SVG cat as the logo, and no
// API call anywhere. It works fully offline because it needs nothing but CSS.
//
// Design of the little state machine (exported so the test can drive it exactly):
//   sit -> walk left / walk right / groom / stretch / nap
//   walk -> flip at an edge, or stop and sit
//   nap -> wake into groom or sit
//   groom / stretch -> sit
//   any pose -> alert (a click): the cat looks up and answers
// Weights and dwell times come from small tables, so "what happens when" is data
// that a test can pin down rather than randomness sprinkled through effects.
// =====================================================================================

import { useEffect, useRef, useState } from 'react';
import styled from '@emotion/styled';

/** Things the cat says back when clicked, cycled in order so tests are stable. */
export const GREETINGS = [
  'Meow! hi.',
  '*purrrrr*',
  'Mrrp?',
  'You again. Good.',
  '*slow blink*',
  '*head bonk*',
  'Mew.',
  '*kneads your lap*',
  'Zzz... meow.',
  'Bring snacks.',
];

/** Pose names the machine knows; the <body class> mirrors the active one. */
export const POSES = ['sit', 'walk-left', 'walk-right', 'groom', 'stretch', 'nap', 'alert'];

// The spawn pose is forced with a deterministic pick (never random) so the render
// and the tests agree on exactly where the cat starts: sitting centre.
export function spawnPose() {
  return 'sit';
}

/**
 * Which pose comes next, given the current one, the cat's position (percent across
 * the play mat) and a random source. The random source is a parameter so the test
 * can hand in a fixed sequence and get an exact trace.
 */
export function nextPose(current, xPercent, rand = Math.random) {
  const r = rand();
  if (current === 'walk-left') return xPercent <= 8 ? 'walk-right' : (r < 0.3 ? 'sit' : 'walk-left');
  if (current === 'walk-right') return xPercent >= 92 ? 'walk-left' : (r < 0.3 ? 'sit' : 'walk-right');
  if (current === 'nap') return r < 0.5 ? 'groom' : 'sit';
  if (current === 'groom' || current === 'stretch' || current === 'sit') {
    if (r < 0.3) return r < 0.15 ? 'walk-left' : 'walk-right';
    if (r < 0.5) return 'groom';
    if (r < 0.65) return 'stretch';
    if (r < 0.8) return 'nap';
    return 'sit';
  }
  return 'sit'; // alert always returns to sit; the page owns that timer instead
}

/** How long a pose lasts, in ms. The click-alert is handled by the page itself. */
export function poseDuration(pose, rand = Math.random) {
  const r = rand();
  if (pose === 'nap') return 4500 + r * 4500;
  if (pose === 'groom') return 2600 + r * 2200;
  if (pose === 'stretch') return 1200 + r * 800;
  if (pose.startsWith('walk')) return 3000 + r * 3000;
  return 2500 + r * 3000; // sit
}

// Walk speed in percent-of-mat per engine tick.
const WALK_STEP = 2.6;
const TICK_MS = 140;
const ALERT_MS = 1500;

// --- layout ---------------------------------------------------------------------------

const Heading = styled.h1`
  margin-bottom: 4px;
`;

const Sub = styled.p`
  color: var(--meow-muted);
  margin-bottom: var(--meow-gap);
`;

// The play mat: a wide surface with a soft horizon band; the cat lives inside it.
const Mat = styled.div`
  position: relative;
  height: 320px;
  border: 2px solid var(--meow-line);
  border-radius: var(--meow-radius);
  background: linear-gradient(180deg, var(--meow-surface) 0%, var(--meow-surface) 62%, var(--meow-chip) 62%, var(--meow-chip) 100%);
  overflow: hidden;

  @media (max-width: 640px) {
    height: 240px;
  }
`;

const Sun = styled.span`
  position: absolute;
  top: 18px;
  right: 22px;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: var(--meow-accent);
  opacity: 0.55;
`;

// The cat is a real button: clickable, keyboard-operable, announced by name.
const Cat = styled.button`
  position: absolute;
  bottom: 8%;
  left: ${(p) => p.$x}%;
  transform: translateX(-50%) ${(p) => (p.$flip ? 'scaleX(-1)' : '')};
  transition: left ${TICK_MS}ms linear, transform 120ms ease;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  line-height: 0;

  &:focus-visible {
    outline: 3px solid var(--meow-accent);
    outline-offset: 4px;
    border-radius: 12px;
  }
`;

const Bubble = styled.span`
  position: absolute;
  bottom: calc(100% + 10px);
  left: 50%;
  transform: translateX(-50%) rotate(-1deg);
  padding: 7px 12px;
  border-radius: 12px 12px 12px 3px;
  background: var(--meow-surface);
  border: 2px solid var(--meow-accent);
  color: var(--meow-text);
  font-size: 0.85rem;
  font-weight: 600;
  white-space: nowrap;
  line-height: 1.4;
  animation: meow-bubble-pop 240ms ease-out;
`;

// What the cat is doing, in words - visible, and announced politely by screen readers.
const Status = styled.p`
  margin: 12px 0 0;
  color: var(--meow-muted);
  font-size: 0.9rem;
`;

const Hint = styled.p`
  margin: 4px 0 var(--meow-gap);
  font-size: 0.9rem;
`;

// --- the cat itself --------------------------------------------------------------------
// The same design language as the nav's CatBalloon mark (same palette variables),
// built sideways this time with legs, a tail and pose parts. Which parts animate is
// decided by data-pose on the wrapper; the keyframes live in global.css.

function YardCat({ pose }) {
  const sleeping = pose === 'nap';
  const alert = pose === 'alert';
  return (
    <div className={`yardcat yardcat--${pose}`} data-pose={pose} aria-hidden="true">
      <svg width="150" height="104" viewBox="0 0 150 104">
        {/* tail - sways when awake, still when asleep */}
        <path className="yc-tail" d="M18 76 C6 70 4 52 14 42 C18 38 24 40 22 46 C16 58 20 68 28 72 Z" fill="var(--meow-accent)" stroke="var(--meow-primary)" strokeWidth="2" />

        {/* back legs (behind the body) */}
        <g className="yc-legs-back">
          <rect x="30" y="78" width="9" height="20" rx="4" fill="var(--meow-accent)" stroke="var(--meow-primary)" strokeWidth="2" />
          <rect x="92" y="78" width="9" height="20" rx="4" fill="var(--meow-accent)" stroke="var(--meow-primary)" strokeWidth="2" />
        </g>

        {/* body - breathes while napping, stretches on command */}
        <ellipse className="yc-body" cx="72" cy="70" rx="50" ry="24" fill="var(--meow-accent)" stroke="var(--meow-primary)" strokeWidth="2.5" />

        {/* front legs */}
        <g className="yc-legs-front">
          <rect x="46" y="80" width="9" height="20" rx="4" fill="var(--meow-accent)" stroke="var(--meow-primary)" strokeWidth="2" />
          <rect x="108" y="80" width="9" height="20" rx="4" fill="var(--meow-accent)" stroke="var(--meow-primary)" strokeWidth="2" />
        </g>

        {/* head - tilts down to groom, lifts on alert, rests when asleep */}
        <g className="yc-head">
          <path d="M104 30 L112 12 L122 28 Z" fill="var(--meow-accent)" stroke="var(--meow-primary)" strokeWidth="2" />
          <path d="M132 28 L142 12 L148 30 Z" fill="var(--meow-accent)" stroke="var(--meow-primary)" strokeWidth="2" />
          <path d="M110 26 L113 19 L118 26 Z" fill="var(--meow-surface)" />
          <path d="M136 26 L141 19 L144 26 Z" fill="var(--meow-surface)" />
          <circle cx="124" cy="44" r="21" fill="var(--meow-accent)" stroke="var(--meow-primary)" strokeWidth="2.5" />

          {/* eyes: round and bright when awake, closed arcs when asleep */}
          {!sleeping && (
            <g>
              <ellipse cx="117" cy="41" rx="2.6" ry="3" fill="var(--meow-text)" />
              <ellipse cx="132" cy="41" rx="2.6" ry="3" fill="var(--meow-text)" />
              <circle cx="116" cy="39.6" r="1" fill="#fffdf7" />
              <circle cx="131" cy="39.6" r="1" fill="#fffdf7" />
            </g>
          )}
          {sleeping && (
            <g>
              <path d="M113 41 q4 3 8 0 M128 41 q4 3 8 0" stroke="var(--meow-text)" strokeWidth="1.8" fill="none" strokeLinecap="round" />
            </g>
          )}

          {/* cheek blush, nose, w-mouth (shared with the logo mark) */}
          <ellipse cx="114" cy="49" rx="2.6" ry="1.5" fill="var(--meow-primary)" fillOpacity="0.4" />
          <ellipse cx="135" cy="49" rx="2.6" ry="1.5" fill="var(--meow-primary)" fillOpacity="0.4" />
          <path d="M123 47 H127 L125 50 Z" fill="var(--meow-text)" />
          <path d="M122.6 51 C123 52.6 124.4 52.6 125 51 C125.6 52.6 127 52.6 127.4 51" fill="none" stroke="var(--meow-text)" strokeWidth="1.4" strokeLinecap="round" />

          {/* whiskers */}
          <path d="M102 46 L110 47 M102 51 L110 50 M148 46 L140 47 M148 51 L140 50" stroke="var(--meow-text)" strokeWidth="1" strokeLinecap="round" fill="none" />

          {/* tongue - only ever out mid-groom */}
          <path className="yc-tongue" d="M124 52 q2 6 4 0 Z" fill="var(--meow-error)" stroke="var(--meow-primary)" strokeWidth="1" />

          {/* alert: a startled brow line is the whole act */}
          {alert && <path d="M118 32 L131 32" stroke="var(--meow-text)" strokeWidth="1.4" strokeLinecap="round" />}
        </g>

        {/* sleep glyphs - float only during a nap */}
        <g className="yc-zzz">
          <text x="140" y="18" fontSize="10" fill="var(--meow-muted)">z</text>
          <text x="146" y="10" fontSize="13" fill="var(--meow-muted)">z</text>
        </g>
      </svg>
    </div>
  );
}

// --- page -------------------------------------------------------------------------------

/**
 * A plain word for the current pose, used in the live region and as the button's
 * accessible name, so nothing depends on seeing the animation.
 */
function poseLabel(pose) {
  switch (pose) {
    case 'walk-left': return 'wandering to the left';
    case 'walk-right': return 'wandering to the right';
    case 'nap': return 'asleep in the sun';
    case 'groom': return 'licking a paw, very serious about it';
    case 'stretch': return 'stretching, quite dramatically';
    case 'alert': return 'looking straight at you';
    default: return 'sitting and thinking';
  }
}

export default function CatPage() {
  const [pose, setPose] = useState(spawnPose);
  const [x, setX] = useState(50);
  const [greeting, setGreeting] = useState(null);
  // the key restarts the bubble's pop animation even for a repeat greeting
  const [bubbleKey, setBubbleKey] = useState(0);
  const clicksRef = useRef(0);
  const poseRef = useRef(pose);
  poseRef.current = pose;
  const xRef = useRef(x);
  xRef.current = x;

  // Users who ask the system for less movement get a cat that stays politely still.
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // The engine: one timer advances the pose machine and slides the cat while walking.
  // A ref-stashed deadline says when the current pose ends; the walk position is
  // bumped a step per tick, so a 3s walk is a dozen small moves, not a jump.
  useEffect(() => {
    if (reducedMotion) return undefined;
    let deadline = Date.now() + poseDuration(poseRef.current);
    const timer = setInterval(() => {
      if (poseRef.current === 'alert') return; // the click handler owns this pose
      if (Date.now() < deadline) {
        if (poseRef.current === 'walk-left') setX((v) => Math.max(6, v - WALK_STEP));
        if (poseRef.current === 'walk-right') setX((v) => Math.min(94, v + WALK_STEP));
        return;
      }
      setPose((current) => {
        const next = nextPose(current, xRef.current);
        deadline = Date.now() + poseDuration(next);
        return next;
      });
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [reducedMotion]);

  function greet() {
    const text = GREETINGS[clicksRef.current % GREETINGS.length];
    clicksRef.current += 1;
    setGreeting(text);
    setBubbleKey((k) => k + 1);
    setPose('alert');
    // Back to sitting after the moment; the engine skips alert, so this owns it.
    window.setTimeout(() => {
      setPose((current) => (current === 'alert' ? 'sit' : current));
    }, ALERT_MS);
  }

  return (
    <section aria-labelledby="cats-heading">
      <Heading id="cats-heading">Mochi&apos;s Corner</Heading>
      <Sub>The only page on MeowLog with nothing on it. No posts, no sign-in needed.</Sub>
      <Hint>Click Mochi and see what you get. Clicking again is not rude here.</Hint>

      <Mat>
        <Sun />
        <Cat
          type="button"
          $x={x}
          $flip={pose === 'walk-left'}
          onClick={greet}
          aria-label={`Mochi the cat, ${poseLabel(pose)}. Click to greet.`}
        >
          {greeting && <Bubble key={bubbleKey}>{greeting}</Bubble>}
          <YardCat pose={pose} />
        </Cat>
      </Mat>

      <Status role="status">Mochi is {poseLabel(pose)}.</Status>
    </section>
  );
}
