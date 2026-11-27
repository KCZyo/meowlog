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
  bottom: 4%;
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
// The drawing follows the sticker-sheet reference from the design review: flat fills,
// a thick round-capped charcoal outline, deliberate hand wobble (one SVG turbulence
// filter over the whole figure), white chest/muzzle/paws and tabby stripes - and,
// most importantly, a COMPLETELY REDRAWN silhouette per pose instead of stretching
// one geometry with transforms. Little "punctuation" glyphs (heart, ?, motion dashes,
// zzz) carry the mood, like the reference's four panels. Which parts animate is
// decided by data-pose on the wrapper; the keyframes live in global.css.
//
// One art entry per silhouette; walk-left reuses walk-right mirrored by the page's
// existing scaleX(-1) on the Cat button, so no duplicated paths. Filter ids carry the
// pose name so two YardCats on one page could never share (or clash over) a filter.

const POSE_ART = {
  'sit': (
<svg width="170" height="150" viewBox="0 0 158 132" role="img">
        <defs><filter id="yc-wobble-sit" x="-8%" y="-8%" width="116%" height="116%"><feTurbulence type="fractalNoise" baseFrequency="0.032" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" xChannelSelector="R" yChannelSelector="G"/></filter></defs>
        <g className="yc-figure" filter="url(#yc-wobble-sit)">
        <g className="yc-tail">
        <path d="M112 116 C132 114 142 100 139 82 C137 72 126 71 126 80" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="13" strokeLinecap="round"/>
        <path d="M112 116 C132 114 142 100 139 82 C137 72 126 71 126 80" fill="none" stroke="var(--meow-cat-fur)" strokeWidth="8.5" strokeLinecap="round"/></g>
        <path className="yc-body" d="M46 120 C37 104 38 78 52 64 C62 54 98 54 108 64 C122 78 123 104 114 120 C100 127 60 127 46 120 Z" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3"/>
        <path d="M80 66 C92 68 100 80 100 94 C100 106 92 112 80 112 C68 112 60 106 60 94 C60 80 68 68 80 66 Z" fill="var(--meow-cat-white)"/>
        <g className="yc-stripes">
        <path d="M49 84 C46 82 44 80 43 77 M51 96 C48 94 46 92 45 90 M111 84 C114 82 116 80 117 77 M109 96 C112 94 114 92 115 90" fill="none" stroke="var(--meow-cat-fur-deep)" strokeWidth="3.4" strokeLinecap="round"/></g>
        <rect x="66" y="99" width="14" height="25" rx="7" fill="var(--meow-cat-white)" stroke="var(--meow-cat-ink)" strokeWidth="2.4"/>
        <rect x="82" y="99" width="14" height="25" rx="7" fill="var(--meow-cat-white)" stroke="var(--meow-cat-ink)" strokeWidth="2.4"/>
        <path d="M70.5 117 L70.5 123 M76.5 117 L76.5 123 M86.5 117 L86.5 123 M92.5 117 L92.5 123" stroke="var(--meow-cat-ink)" strokeWidth="1.4" strokeLinecap="round"/>
        <g className="yc-head">
        <path d="M64 27 L57 4.5 L80 15 Z" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3" strokeLinejoin="round"/>
        <path d="M96 27 L103 4.5 L80 15 Z" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3" strokeLinejoin="round"/>
        <circle cx="80" cy="40" r="25" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3"/>
        <path d="M64.5 14.5 L59 7.5 L72.5 13.5 Z" fill="var(--meow-cat-pink)"/>
        <path d="M95.5 14.5 L101 7.5 L87.5 13.5 Z" fill="var(--meow-cat-pink)"/>
        <path d="M74.5 23.5 L76.25 18 M80 22.5 L80 17 M85.5 23.5 L83.75 18" fill="none" stroke="var(--meow-cat-fur-deep)" strokeWidth="3" strokeLinecap="round"/>
        <ellipse cx="71" cy="36" rx="2.75" ry="3.5" fill="var(--meow-cat-ink)"/>
        <ellipse cx="89" cy="36" rx="2.75" ry="3.5" fill="var(--meow-cat-ink)"/>
        <circle cx="70.25" cy="34" r="1" fill="var(--meow-cat-white)"/>
        <circle cx="88.25" cy="34" r="1" fill="var(--meow-cat-white)"/>
        <ellipse cx="80" cy="49" rx="11" ry="6.5" fill="var(--meow-cat-white)"/>
        <ellipse cx="64.5" cy="44" rx="4.88" ry="3.00" fill="var(--meow-cat-pink)" opacity="0.55"/>
        <ellipse cx="95.5" cy="44" rx="4.88" ry="3.00" fill="var(--meow-cat-pink)" opacity="0.55"/>
        <path d="M77.5 44 L82.5 44 L80 47 Z" fill="var(--meow-cat-ink)"/>
        <path d="M77.25 48 C78 50.5 79.25 50.5 80 48 M80 48 C80.75 50.5 82 50.5 82.75 48" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="1.8" strokeLinecap="round"/>
        <path d="M56 41.5 L40 38.75 M56 45.5 L39 45 M56 49.5 L40 53 M104 41.5 L120 38.75 M104 45.5 L121 45 M104 49.5 L120 53" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="1.5" strokeLinecap="round"/></g></g>
      </svg>
  ),
  'alert': (
<svg width="170" height="150" viewBox="0 0 158 132" role="img">
        <defs><filter id="yc-wobble-alert" x="-8%" y="-8%" width="116%" height="116%"><feTurbulence type="fractalNoise" baseFrequency="0.032" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" xChannelSelector="R" yChannelSelector="G"/></filter></defs>
        <g className="yc-figure" filter="url(#yc-wobble-alert)">
        <g className="yc-tail">
        <path d="M112 114 C134 112 146 92 141 70 C138.5 60 127 61 129 71" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="13" strokeLinecap="round"/>
        <path d="M112 114 C134 112 146 92 141 70 C138.5 60 127 61 129 71" fill="none" stroke="var(--meow-cat-fur)" strokeWidth="8.5" strokeLinecap="round"/></g>
        <path className="yc-body" d="M46 120 C37 104 38 78 52 64 C62 54 98 54 108 64 C122 78 123 104 114 120 C100 127 60 127 46 120 Z" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3"/>
        <path d="M80 66 C92 68 100 80 100 94 C100 106 92 112 80 112 C68 112 60 106 60 94 C60 80 68 68 80 66 Z" fill="var(--meow-cat-white)"/>
        <g className="yc-stripes">
        <path d="M49 84 C46 82 44 80 43 77 M51 96 C48 94 46 92 45 90 M111 84 C114 82 116 80 117 77 M109 96 C112 94 114 92 115 90" fill="none" stroke="var(--meow-cat-fur-deep)" strokeWidth="3.4" strokeLinecap="round"/></g>
        <rect x="66" y="99" width="14" height="25" rx="7" fill="var(--meow-cat-white)" stroke="var(--meow-cat-ink)" strokeWidth="2.4"/>
        <rect x="82" y="99" width="14" height="25" rx="7" fill="var(--meow-cat-white)" stroke="var(--meow-cat-ink)" strokeWidth="2.4"/>
        <path d="M70.5 117 L70.5 123 M76.5 117 L76.5 123 M86.5 117 L86.5 123 M92.5 117 L92.5 123" stroke="var(--meow-cat-ink)" strokeWidth="1.4" strokeLinecap="round"/>
        <g className="yc-head">
        <path d="M64 25 L57 2.5 L80 13 Z" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3" strokeLinejoin="round"/>
        <path d="M96 25 L103 2.5 L80 13 Z" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3" strokeLinejoin="round"/>
        <circle cx="80" cy="38" r="25" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3"/>
        <path d="M64.5 12.5 L59 5.5 L72.5 11.5 Z" fill="var(--meow-cat-pink)"/>
        <path d="M95.5 12.5 L101 5.5 L87.5 11.5 Z" fill="var(--meow-cat-pink)"/>
        <path d="M74.5 21.5 L76.25 16 M80 20.5 L80 15 M85.5 21.5 L83.75 16" fill="none" stroke="var(--meow-cat-fur-deep)" strokeWidth="3" strokeLinecap="round"/>
        <ellipse cx="71" cy="34" rx="3.25" ry="4" fill="var(--meow-cat-ink)"/>
        <ellipse cx="89" cy="34" rx="3.25" ry="4" fill="var(--meow-cat-ink)"/>
        <circle cx="71" cy="31.5" r="1.125" fill="var(--meow-cat-white)"/>
        <circle cx="88.8" cy="31.5" r="1.125" fill="var(--meow-cat-white)"/>
        <ellipse cx="80" cy="47" rx="11" ry="6.5" fill="var(--meow-cat-white)"/>
        <ellipse cx="64.5" cy="42" rx="4.88" ry="3.00" fill="var(--meow-cat-pink)" opacity="0.55"/>
        <ellipse cx="95.5" cy="42" rx="4.88" ry="3.00" fill="var(--meow-cat-pink)" opacity="0.55"/>
        <path d="M77.5 42 L82.5 42 L80 45 Z" fill="var(--meow-cat-ink)"/>
        <path d="M77.25 46 C78 48.5 79.25 48.5 80 46 M80 46 C80.75 48.5 82 48.5 82.75 46" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="1.8" strokeLinecap="round"/>
        <path d="M56 39.5 L40 36.75 M56 43.5 L39 43 M56 47.5 L40 51 M104 39.5 L120 36.75 M104 43.5 L121 43 M104 47.5 L120 51" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="1.5" strokeLinecap="round"/></g>
        <g className="yc-heart">
        <path d="M141 31 C135 26 131 22 131 18 C131 14 134 11.5 137.4 11.5 C139.5 11.5 141 13 141 14.8 C141 13 142.5 11.5 144.6 11.5 C148 11.5 151 14 151 18 C151 22 147 26 141 31 Z" fill="var(--meow-cat-pink)"/></g></g>
      </svg>
  ),
  'groom': (
<svg width="170" height="150" viewBox="0 0 158 132" role="img">
        <defs><filter id="yc-wobble-groom" x="-8%" y="-8%" width="116%" height="116%"><feTurbulence type="fractalNoise" baseFrequency="0.032" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" xChannelSelector="R" yChannelSelector="G"/></filter></defs>
        <g className="yc-figure" filter="url(#yc-wobble-groom)">
        <g className="yc-tail">
        <path d="M112 116 C132 114 142 100 139 82 C137 72 126 71 126 80" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="13" strokeLinecap="round"/>
        <path d="M112 116 C132 114 142 100 139 82 C137 72 126 71 126 80" fill="none" stroke="var(--meow-cat-fur)" strokeWidth="8.5" strokeLinecap="round"/></g>
        <path className="yc-body" d="M46 120 C37 104 38 78 52 64 C62 54 98 54 108 64 C122 78 123 104 114 120 C100 127 60 127 46 120 Z" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3"/>
        <path d="M80 66 C92 68 100 80 100 94 C100 106 92 112 80 112 C68 112 60 106 60 94 C60 80 68 68 80 66 Z" fill="var(--meow-cat-white)"/>
        <g className="yc-stripes">
        <path d="M49 84 C46 82 44 80 43 77 M51 96 C48 94 46 92 45 90 M111 84 C114 82 116 80 117 77 M109 96 C112 94 114 92 115 90" fill="none" stroke="var(--meow-cat-fur-deep)" strokeWidth="3.4" strokeLinecap="round"/></g>
        <rect x="82" y="99" width="14" height="25" rx="7" fill="var(--meow-cat-white)" stroke="var(--meow-cat-ink)" strokeWidth="2.4"/>
        <rect x="95" y="64" width="20" height="14" rx="7" fill="var(--meow-cat-white)" stroke="var(--meow-cat-ink)" strokeWidth="2.4"/>
        <g transform="rotate(16 92 52)"><g className="yc-head">
        <path d="M77.92 40.56 L71.76 20.76 L92 30 Z" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3" strokeLinejoin="round"/>
        <path d="M106.08 40.56 L112.24 20.76 L92 30 Z" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3" strokeLinejoin="round"/>
        <circle cx="92" cy="52" r="22" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3"/>
        <path d="M78.36 29.56 L73.52 23.4 L85.4 28.68 Z" fill="var(--meow-cat-pink)"/>
        <path d="M105.64 29.56 L110.48 23.4 L98.6 28.68 Z" fill="var(--meow-cat-pink)"/>
        <path d="M87.16 37.48 L88.7 32.64 M92 36.6 L92 31.76 M96.84 37.48 L95.3 32.64" fill="none" stroke="var(--meow-cat-fur-deep)" strokeWidth="3" strokeLinecap="round"/>
        <path d="M80.56 50.24 C82.76 46.28 87.16 46.28 89.36 50.24 M94.64 50.24 C96.84 46.28 101.24 46.28 103.44 50.24" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="2" strokeLinecap="round"/>
        <ellipse cx="92" cy="59.92" rx="9.68" ry="5.72" fill="var(--meow-cat-white)"/>
        <ellipse cx="78.36" cy="55.52" rx="4.29" ry="2.64" fill="var(--meow-cat-pink)" opacity="0.55"/>
        <ellipse cx="105.64" cy="55.52" rx="4.29" ry="2.64" fill="var(--meow-cat-pink)" opacity="0.55"/>
        <path d="M89.8 55.52 L94.2 55.52 L92 58.16 Z" fill="var(--meow-cat-ink)"/>
        <path d="M89.58 59.04 C90.24 61.24 91.34 61.24 92 59.04 M92 59.04 C92.66 61.24 93.76 61.24 94.42 59.04" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="1.8" strokeLinecap="round"/>
        <path className="yc-tongue" d="M90.68 59.92 C91.12 65.64 93.32 65.64 93.76 59.92 Z" fill="var(--meow-cat-pink)" stroke="var(--meow-cat-ink)" strokeWidth="1"/>
        <path d="M70.88 53.32 L64.5 50.9 M70.88 56.84 L63.62 56.4 M70.88 60.36 L64.5 63.44 M113.12 53.32 L119.5 50.9 M113.12 56.84 L120.38 56.4 M113.12 60.36 L119.5 63.44" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="1.5" strokeLinecap="round"/></g></g></g>
      </svg>
  ),
  'walk-right': (
<svg width="170" height="150" viewBox="0 0 158 132" role="img">
        <defs><filter id="yc-wobble-walk-right" x="-8%" y="-8%" width="116%" height="116%"><feTurbulence type="fractalNoise" baseFrequency="0.032" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" xChannelSelector="R" yChannelSelector="G"/></filter></defs>
        <g className="yc-figure" filter="url(#yc-wobble-walk-right)">
        <g className="yc-tail">
        <path d="M46 78 C32 72 28 56 34 42 C38 33 47 36 45 45" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="12" strokeLinecap="round"/>
        <path d="M46 78 C32 72 28 56 34 42 C38 33 47 36 45 45" fill="none" stroke="var(--meow-cat-fur)" strokeWidth="9" strokeLinecap="round"/></g>
        <g className="yc-legs-back">
        <rect x="50" y="95" width="11" height="23" rx="5.5" fill="var(--meow-cat-white)" stroke="var(--meow-cat-ink)" strokeWidth="2.5" transform="rotate(-14 55 100)"/>
        <rect x="64" y="98" width="11" height="20" rx="5.5" fill="var(--meow-cat-white)" stroke="var(--meow-cat-ink)" strokeWidth="2.5"/></g>
        <path className="yc-body" d="M52 72 C44 76 40 86 42 96 C44 104 52 106 62 106 L104 106 C116 106 124 100 124 90 C124 80 118 72 108 70 C92 66 62 68 52 72 Z" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3"/>
        <g className="yc-stripes">
        <path d="M63 80 C64 76 65.5 73 68 71 M79 78 C80 74 81.5 71 84 69 M95 77 C96 73 97.5 71 100 69" fill="none" stroke="var(--meow-cat-fur-deep)" strokeWidth="3.4" strokeLinecap="round"/></g>
        <g className="yc-legs-front">
        <rect x="104" y="95" width="11" height="16" rx="5.5" fill="var(--meow-cat-white)" stroke="var(--meow-cat-ink)" strokeWidth="2.5" transform="rotate(-16 109 97)"/>
        <rect x="116" y="95" width="11" height="21" rx="5.5" fill="var(--meow-cat-white)" stroke="var(--meow-cat-ink)" strokeWidth="2.5"/></g>
        <g transform="translate(-4 5)"><g className="yc-head">
        <path d="M114.56 41.08 L108.68 22.18 L128 31 Z" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3" strokeLinejoin="round"/>
        <path d="M141.44 41.08 L147.32 22.18 L128 31 Z" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3" strokeLinejoin="round"/>
        <circle cx="128" cy="52" r="21" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3"/>
        <path d="M114.98 30.58 L110.36 24.7 L121.7 29.74 Z" fill="var(--meow-cat-pink)"/>
        <path d="M141.02 30.58 L145.64 24.7 L134.3 29.74 Z" fill="var(--meow-cat-pink)"/>
        <path d="M123.38 38.14 L124.85 33.52 M128 37.3 L128 32.68 M132.62 38.14 L131.15 33.52" fill="none" stroke="var(--meow-cat-fur-deep)" strokeWidth="3" strokeLinecap="round"/>
        <ellipse cx="120.44" cy="48.64" rx="2.31" ry="2.94" fill="var(--meow-cat-ink)"/>
        <ellipse cx="135.56" cy="48.64" rx="2.31" ry="2.94" fill="var(--meow-cat-ink)"/>
        <circle cx="119.81" cy="46.96" r="0.84" fill="var(--meow-cat-white)"/>
        <circle cx="134.93" cy="46.96" r="0.84" fill="var(--meow-cat-white)"/>
        <ellipse cx="128" cy="59.56" rx="9.24" ry="5.46" fill="var(--meow-cat-white)"/>
        <ellipse cx="114.98" cy="55.36" rx="4.09" ry="2.52" fill="var(--meow-cat-pink)" opacity="0.55"/>
        <ellipse cx="141.02" cy="55.36" rx="4.09" ry="2.52" fill="var(--meow-cat-pink)" opacity="0.55"/>
        <path d="M125.9 55.36 L130.1 55.36 L128 57.88 Z" fill="var(--meow-cat-ink)"/>
        <path d="M125.69 58.72 C126.32 60.82 127.37 60.82 128 58.72 M128 58.72 C128.63 60.82 129.68 60.82 130.31 58.72" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="1.8" strokeLinecap="round"/>
        <path d="M148.16 53.26 L161.6 50.95 M148.16 56.62 L162.44 56.2 M148.16 59.98 L161.6 62.92" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="1.5" strokeLinecap="round"/></g></g>
        <g className="yc-query">
        <text x="147" y="20" fontSize="18" fontWeight="700" fill="var(--meow-cat-fur-deep)" fontFamily="system-ui, sans-serif">?</text></g></g>
      </svg>
  ),
  'stretch': (
<svg width="170" height="150" viewBox="0 0 158 132" role="img">
        <defs><filter id="yc-wobble-stretch" x="-8%" y="-8%" width="116%" height="116%"><feTurbulence type="fractalNoise" baseFrequency="0.032" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" xChannelSelector="R" yChannelSelector="G"/></filter></defs>
        <g className="yc-figure" filter="url(#yc-wobble-stretch)">
        <g className="yc-tail">
        <path d="M30 66 C24 52 26 38 34 30 C40 24 48 28 44 36" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="13" strokeLinecap="round"/>
        <path d="M30 66 C24 52 26 38 34 30 C40 24 48 28 44 36" fill="none" stroke="var(--meow-cat-fur)" strokeWidth="8.5" strokeLinecap="round"/></g>
        <path className="yc-body" d="M28 96 C20 78 26 60 42 54 C56 49 70 56 82 70 C92 82 100 90 110 94 C118 97 122 102 120 107 L58 111 C42 111 32 106 28 96 Z" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3"/>
        <g className="yc-stripes">
        <path d="M36 66 C37 62 38.5 59 41 56 M50 60 C51 56 52.5 53 55 51" fill="none" stroke="var(--meow-cat-fur-deep)" strokeWidth="3.4" strokeLinecap="round"/></g>
        <rect x="114" y="102" width="32" height="11" rx="5.5" fill="var(--meow-cat-white)" stroke="var(--meow-cat-ink)" strokeWidth="2.4"/>
        <rect x="122" y="111" width="28" height="11" rx="5.5" fill="var(--meow-cat-white)" stroke="var(--meow-cat-ink)" strokeWidth="2.4"/>
        <g transform="rotate(-8 126 82)"><g className="yc-head">
        <path d="M112.56 71.08 L106.68 52.18 L126 61 Z" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3" strokeLinejoin="round"/>
        <path d="M139.44 71.08 L145.32 52.18 L126 61 Z" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3" strokeLinejoin="round"/>
        <circle cx="126" cy="82" r="21" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3"/>
        <path d="M112.98 60.58 L108.36 54.7 L119.7 59.74 Z" fill="var(--meow-cat-pink)"/>
        <path d="M139.02 60.58 L143.64 54.7 L132.3 59.74 Z" fill="var(--meow-cat-pink)"/>
        <path d="M121.38 68.14 L122.85 63.52 M126 67.3 L126 62.68 M130.62 68.14 L129.15 63.52" fill="none" stroke="var(--meow-cat-fur-deep)" strokeWidth="3" strokeLinecap="round"/>
        <path d="M115.08 80.32 C117.18 76.54 121.38 76.54 123.48 80.32 M128.52 80.32 C130.62 76.54 134.82 76.54 136.92 80.32" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="2" strokeLinecap="round"/>
        <ellipse cx="126" cy="89.56" rx="9.24" ry="5.46" fill="var(--meow-cat-white)"/>
        <ellipse cx="112.98" cy="85.36" rx="4.09" ry="2.52" fill="var(--meow-cat-pink)" opacity="0.55"/>
        <ellipse cx="139.02" cy="85.36" rx="4.09" ry="2.52" fill="var(--meow-cat-pink)" opacity="0.55"/>
        <path d="M123.9 85.36 L128.1 85.36 L126 87.88 Z" fill="var(--meow-cat-ink)"/>
        <path d="M123.69 88.72 C124.32 90.82 125.37 90.82 126 88.72 M126 88.72 C126.63 90.82 127.68 90.82 128.31 88.72" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="1.8" strokeLinecap="round"/>
        <path d="M146.16 83.26 L159.6 80.95 M146.16 86.62 L160.44 86.2 M146.16 89.98 L159.6 92.92" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="1.5" strokeLinecap="round"/></g></g>
        <g className="yc-dashes">
        <path d="M10 58 L22 51 M8 74 L20 69" fill="none" stroke="var(--meow-cat-fur-deep)" strokeWidth="3.2" strokeLinecap="round"/></g></g>
      </svg>
  ),
  'nap': (
<svg width="170" height="150" viewBox="0 0 158 132" role="img">
        <defs><filter id="yc-wobble-nap" x="-8%" y="-8%" width="116%" height="116%"><feTurbulence type="fractalNoise" baseFrequency="0.032" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" xChannelSelector="R" yChannelSelector="G"/></filter></defs>
        <g className="yc-figure" filter="url(#yc-wobble-nap)">
        <path className="yc-body" d="M30 104 C24 90 32 72 50 64 C70 56 100 55 118 62 C134 68 141 82 139 94 C137 102 130 106 120 106 L46 106 C38 106 32 108 30 104 Z" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3"/>
        <g className="yc-stripes">
        <path d="M58 66 C59 62 60.5 59 63 56 M76 61 C77 57 78.5 55 81 53 M94 59 C95 55 96.5 53 99 51" fill="none" stroke="var(--meow-cat-fur-deep)" strokeWidth="3.4" strokeLinecap="round"/></g>
        <g className="yc-tail">
        <path d="M34 104 C58 114 106 114 132 103" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="13" strokeLinecap="round"/>
        <path d="M34 104 C58 114 106 114 132 103" fill="none" stroke="var(--meow-cat-fur)" strokeWidth="8.5" strokeLinecap="round"/></g>
        <g transform="translate(6 8)"><g className="yc-head">
        <path d="M57.2 73.6 L51.6 55.6 L70 64 Z" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3" strokeLinejoin="round"/>
        <path d="M82.8 73.6 L88.4 55.6 L70 64 Z" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3" strokeLinejoin="round"/>
        <circle cx="70" cy="84" r="20" fill="var(--meow-cat-fur)" stroke="var(--meow-cat-ink)" strokeWidth="3"/>
        <path d="M57.6 63.6 L53.2 58 L64 62.8 Z" fill="var(--meow-cat-pink)"/>
        <path d="M82.4 63.6 L86.8 58 L76 62.8 Z" fill="var(--meow-cat-pink)"/>
        <path d="M65.6 70.8 L67 66.4 M70 70 L70 65.6 M74.4 70.8 L73 66.4" fill="none" stroke="var(--meow-cat-fur-deep)" strokeWidth="3" strokeLinecap="round"/>
        <path d="M59.6 82.4 C61.6 78.8 65.6 78.8 67.6 82.4 M72.4 82.4 C74.4 78.8 78.4 78.8 80.4 82.4" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="2" strokeLinecap="round"/>
        <ellipse cx="70" cy="91.2" rx="8.8" ry="5.2" fill="var(--meow-cat-white)"/>
        <ellipse cx="57.6" cy="87.2" rx="3.90" ry="2.40" fill="var(--meow-cat-pink)" opacity="0.55"/>
        <ellipse cx="82.4" cy="87.2" rx="3.90" ry="2.40" fill="var(--meow-cat-pink)" opacity="0.55"/>
        <path d="M68 87.2 L72 87.2 L70 89.6 Z" fill="var(--meow-cat-ink)"/>
        <path d="M67.8 90.4 C68.4 92.4 69.4 92.4 70 90.4 M70 90.4 C70.6 92.4 71.6 92.4 72.2 90.4" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="1.8" strokeLinecap="round"/>
        <path d="M50.8 85.2 L38 83 M50.8 88.4 L37.2 88 M50.8 91.6 L38 94.4" fill="none" stroke="var(--meow-cat-ink)" strokeWidth="1.5" strokeLinecap="round"/></g></g>
        <g className="yc-zzz">
        <text x="134" y="36" fontSize="11" fill="var(--meow-muted)" fontFamily="system-ui, sans-serif">z</text>
        <text x="144" y="24" fontSize="15" fill="var(--meow-muted)" fontFamily="system-ui, sans-serif">z</text></g></g>
      </svg>
  ),
};

function YardCat({ pose }) {
  return (
    <div className={`yardcat yardcat--${pose}`} data-pose={pose} aria-hidden="true">
      {POSE_ART[pose] || POSE_ART.sit}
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
