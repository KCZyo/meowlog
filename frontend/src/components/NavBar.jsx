// =====================================================================================
// frontend/src/components/NavBar.jsx
// -------------------------------------------------------------------------------------
// The navigation: cat-balloon logo, page links, and - top right - one person control
// that owns every account action. The bar never shows "Sign in" / "Create account" as
// tabs; that whole area lives behind the person, Twitter/Threads style.
//
// Two layouts, chosen by width:
//   wide  (>= 1025px)  full-width bar, logo far left, page links dead-centre, and a
//                      pill button on the right showing a person icon plus text
//                      ("Sign in" when nobody is signed in, "@username" when somebody
//                      is). The pill opens the account list below it.
//   narrow (<= 1024px) phones and iPads: nothing in the middle. The top-right corner
//                      carries two round icon buttons side by side - the person
//                      (account list) and three horizontal lines (page list).
//
// Lists close on navigation, Escape, or a click/tap outside the bar. Only one layout
// is ever in the DOM: useIsNarrow() follows the same media query the CSS uses, so a
// screen reader never hears the same link twice.
// =====================================================================================

import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import styled from '@emotion/styled';
import { logout } from '../api.js';

/** Below this width the bar switches to the icon-button layout (phone + iPad). */
const NARROW_QUERY = '(max-width: 1024px)';
/* Below this width the phone bottom tab bar appears (see the bottom of the file). */
const PHONE_WIDTH = '(max-width: 640px)';

/** True while the window is phone/iPad sized; re-renders when it crosses the line. */
function useIsNarrow() {
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW_QUERY).matches);

  useEffect(() => {
    const media = window.matchMedia(NARROW_QUERY);
    const onChange = (event) => setNarrow(event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  return narrow;
}

/** True only at phone width, where the bottom tab bar takes over. */
function useIsPhone() {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE_WIDTH).matches);

  useEffect(() => {
    const media = window.matchMedia(PHONE_WIDTH);
    const onChange = (event) => setPhone(event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  return phone;
}

// A full-width bar pinned to the very top of every page. Three grid columns on a wide
// window: logo far left, links dead-centre, account pill on the right. On a narrow
// window the second column carries the two icon buttons and no links render in the bar.
const Bar = styled.nav`
  position: sticky;
  top: 0;
  z-index: 10;
  background: var(--meow-primary); /* solid fallback */
  /* Frosted bar: the semi-transparent token is applied on top of the solid
     fallback, so the bar still reads correctly if backdrop-filter is missing. */
  @supports (backdrop-filter: blur(6px)) {
    background: var(--meow-bar-bg);
    backdrop-filter: blur(6px);
  }
  color: var(--meow-on-primary);
  padding: 10px var(--meow-gap);
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 10px 12px;

  @media (max-width: 1024px) {
    grid-template-columns: 1fr auto;
  }
`;

const Right = styled.span`
  grid-column: 3;
  justify-self: end;
  display: flex;
  align-items: center;
  gap: 8px;

  @media (max-width: 1024px) {
    grid-column: 2;
  }
`;

const Brand = styled(Link)`
  grid-column: 1;
  justify-self: start;
  display: flex;
  align-items: center;
  gap: 10px;
  color: inherit;
  text-decoration: none;
  font-weight: 700;
  font-size: 1.2rem;

  &:hover {
    text-decoration: underline;
  }

  /* Personality, hover only: the balloon swings from the string and the cat
     blinks once. Keyframes live in global.css; reduced-motion flattens them,
     and transform-origin keeps the swing pivoting at the string, not the
     middle of the face. */
  &:hover .cat-mark {
    animation: meow-wag 0.55s ease;
    transform-origin: 50% 100%;
  }

  &:hover .cat-eyelids {
    animation: meow-blink 0.55s ease;
    transform-box: fill-box;
    transform-origin: center;
  }
`;

const Links = styled.ul`
  grid-column: 2;
  justify-self: center;
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
`;

const Tab = styled(NavLink)`
  display: block;
  padding: 6px 10px;
  border-radius: 8px;
  color: inherit;
  text-decoration: none;

  &:hover { background: var(--meow-on-primary-soft); }

  &[aria-current='page'] {
    background: var(--meow-accent);
    color: var(--meow-on-accent);
    font-weight: 700;
    /* The pill pops the moment it becomes the active tab: the Tab below is
       keyed on aria-current, so React re-mounts that one link when the route
       changes and the entrance animation replays. Eyes follow the switch. */
    animation: meow-tab-pop 0.28s cubic-bezier(0.34, 1.56, 0.64, 1);
  }
`;

// The two round icon buttons in the top-right corner of a phone / iPad bar.
const IconButton = styled.button`
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  border: 2px solid var(--meow-on-primary-line);
  background: transparent;
  color: var(--meow-on-primary);
  cursor: pointer;

  &:hover { background: var(--meow-on-primary-soft); }

  &[aria-expanded='true'] {
    background: var(--meow-accent);
    border-color: var(--meow-accent);
    color: var(--meow-on-accent);
  }
`;

// The bell beside the account controls: a link, not a menu - one destination.
// The unread dot is content (a span), not a title attribute, so it is announced.
const BellLink = styled(Link)`
  position: relative;
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  border: 2px solid var(--meow-on-primary-line);
  background: transparent;
  color: var(--meow-on-primary);

  &:hover { background: var(--meow-on-primary-soft); }

  &[aria-current='page'] {
    background: var(--meow-accent);
    border-color: var(--meow-accent);
    color: var(--meow-on-accent);
  }

  /* Hover grows the bell a touch - a small cue that it is a control. */
  &:hover svg { transform: scale(1.12); }
  svg { transition: transform 0.15s ease; }
`

// Wrapper around the bell icon that rings when there are unread
// notifications; the JSX keys it on the count, so each new alert rings.
const BellRinger = styled.span`
  display: grid;
  place-items: center;
  transform-origin: 50% 15%; /* the bell hangs from its crown */

  ${(props) => (props.$ring
    ? 'animation: meow-bell-ring 0.9s ease-in-out 0.25s 2;'
    : '')}
`;

const UnreadDot = styled.span`
  position: absolute;
  top: -4px;
  right: -4px;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--meow-error);
  color: #fffdf7;
  font-size: 0.7rem;
  font-weight: 700;
  /* Pop in with an overshoot: a new badge cannot be missed. Keyed on the
     count in the JSX, so the count changing replays the pop. */
  animation: meow-badge-pop 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
  transform-origin: center;
  display: grid;
  place-items: center;
`;

// The wide-window equivalent: the same person, plus text (Sign in / @username).
const Pill = styled.button`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 14px;
  border-radius: 999px;
  border: 2px solid var(--meow-on-primary-line);
  background: transparent;
  color: var(--meow-on-primary);
  font: inherit;
  font-weight: 600;
  cursor: pointer;

  &:hover { background: var(--meow-on-primary-soft); }

  &[aria-expanded='true'] {
    background: var(--meow-accent);
    border-color: var(--meow-accent);
    color: var(--meow-on-accent);
  }
`;

// The list a button opens: hangs from the bottom edge of the bar, flush right.
const Panel = styled.ul`
  position: absolute;
  top: 100%;
  right: var(--meow-gap);
  margin: 6px 0 0;
  padding: 8px;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 210px;
  background: var(--meow-background);
  color: var(--meow-text);
  border: 2px solid var(--meow-accent);
  border-radius: 12px;
  box-shadow: 0 10px 24px var(--meow-shadow);
`;

const panelItemStyles = `
  display: block;
  width: 100%;
  padding: 9px 12px;
  border-radius: 8px;
  border: 2px solid transparent;
  background: transparent;
  color: var(--meow-text);
  text-decoration: none;
  font: inherit;
  text-align: left;
  cursor: pointer;

  &:hover { background: rgba(217, 139, 95, 0.22); }

  &[aria-current='page'] {
    background: var(--meow-accent);
    color: var(--meow-on-accent);
    font-weight: 700;
  }
`;

const PanelTab = styled(NavLink)`
  ${panelItemStyles}
`;

const PanelAction = styled.button`
  ${panelItemStyles}
`;

// The phone bottom bar: the five destinations a thumb can reach without
// stretching. It only renders below PHONE_WIDTH (narrower than the nav's own
// icon-button breakpoint, so tablets keep the top bar alone). The top bar stays
// exactly as it is - this adds reachability, it does not replace navigation.
const BottomBar = styled.nav`
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 5; /* below the nav panels (10) and far below dialogs (20) */
  display: flex;
  justify-content: space-around;
  align-items: stretch;
  padding: 6px 8px calc(6px + env(safe-area-inset-bottom, 0px));
  background: var(--meow-primary);
  color: var(--meow-on-primary);
  border-top: 2px solid var(--meow-on-primary-line);
`;

const BottomTab = styled(NavLink)`
  display: grid;
  justify-items: center;
  gap: 2px;
  padding: 4px 10px;
  border-radius: 10px;
  color: inherit;
  text-decoration: none;
  font-size: 0.72rem;
  font-weight: 600;

  &:hover { background: var(--meow-on-primary-soft); }

  transition: transform 0.12s ease, background-color 0.2s ease;

  &:active {
    transform: scale(0.94);
  }

  &[aria-current='page'] {
    background: var(--meow-accent);
    color: var(--meow-on-accent);
    /* Same pop as the wide nav pill - the keyed Tab re-mounts on switch. */
    animation: meow-tab-pop 0.28s cubic-bezier(0.34, 1.56, 0.64, 1);
  }
`;

const BottomGlyph = styled.span`
  font-size: 1.25rem;
  line-height: 1;
`;

// "Signed in as @name": a label inside the panel, not a link.
const PanelHandle = styled.span`
  display: block;
  padding: 4px 12px 2px;
  font-size: 0.85rem;
  color: var(--meow-muted);
`;

const Note = styled.p`
  grid-column: 1 / -1;
  margin: 0;
  text-align: center;
  font-size: 0.9rem;
  color: var(--meow-on-primary);
`;

/**
 * The MeowLog mark: a cat face on a balloon string, drawn emoji-style - rounded
 * triangle ears with a pale inner ear, big eyes with a catchlight dot, a dusting of
 * cheek blush, a tiny nose over a "w" mouth, and four whiskers. Colours come from the
 * same custom properties as the rest of the site, so the mark cannot drift from the
 * palette. The matching PNG icons are generated by tools/make-icons.ps1.
 * Decorative, so hidden from assistive technology.
 */
function CatBalloon() {
  return (
    <svg
      className="cat-mark"
      width="34"
      height="34"
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
    >
      {/* ears: warm orange with a pale inner ear */}
      <path d="M14.1 4.3 L20.8 19.2 L9.4 19.2 Z" fill="var(--meow-accent)" />
      <path d="M33.9 4.3 L38.6 19.2 L27.2 19.2 Z" fill="var(--meow-accent)" />
      <path d="M14.1 9.7 L15.8 12.8 L12.3 12.8 Z" fill="var(--meow-surface)" />
      <path d="M33.9 9.7 L35.7 12.8 L32.2 12.8 Z" fill="var(--meow-surface)" />

      {/* the balloon head */}
      <circle cx="24" cy="23.3" r="14.1" fill="var(--meow-accent)" />

      {/* cheek blush - the same brown, faintly */}
      <ellipse cx="18.4" cy="24.6" rx="2.1" ry="1.2" fill="var(--meow-primary)" fillOpacity="0.4" />
      <ellipse cx="29.6" cy="24.6" rx="2.1" ry="1.2" fill="var(--meow-primary)" fillOpacity="0.4" />

      {/* big eyes, each with a catchlight */}
      <ellipse cx="19.1" cy="20.1" rx="2.1" ry="2.4" fill="var(--meow-text)" />
      <ellipse cx="28.9" cy="20.1" rx="2.1" ry="2.4" fill="var(--meow-text)" />
      <circle cx="18.3" cy="18.7" r="1.0" fill="#fffdf7" />
      <circle cx="28.0" cy="18.7" r="1.0" fill="#fffdf7" />

      {/* tiny nose over a "w" mouth */}
      <path d="M22.9 23.3 H25.1 L24 24.8 Z" fill="var(--meow-text)" />
      <path
        d="M22.2 25.2 C22.6 26.5 23.6 26.5 24 25.0 C24.4 26.5 25.4 26.5 25.8 25.2"
        fill="none"
        stroke="var(--meow-text)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />

      {/* whiskers */}
      <path
        d="M9.6 22.2 L15.4 23.1 M9.7 25.3 L15.4 24.7 M38.4 22.2 L32.6 23.1 M38.3 25.3 L32.6 24.7"
        stroke="var(--meow-text)"
        strokeWidth="1.0"
        strokeLinecap="round"
        fill="none"
      />

      {/* the balloon string */}
      <path
        d="M24 37.5 C27.2 38.5 20.8 39.1 24 39.7"
        stroke="var(--meow-accent)"
        strokeWidth="1.7"
        strokeLinecap="round"
        fill="none"
      />

      {/* Eyelids for the hover blink: skin-coloured bars that sweep down over
          the eyes once (meow-blink, defined in global.css). Invisible until
          the brand link is hovered. */}
      <g className="cat-eyelids">
        <rect x="16.6" y="17.2" width="5" height="6.2" rx="2.2" fill="var(--meow-accent)" />
        <rect x="26.4" y="17.2" width="5" height="6.2" rx="2.2" fill="var(--meow-accent)" />
      </g>
    </svg>
  );
}

/** Three horizontal lines - the universal "more" handle. */
function Hamburger() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M4 7h16M4 12h16M4 17h16"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

/** A crescent moon - the dark-theme handle (shown while the light theme is active). */
function Moon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z" fill="currentColor" />
    </svg>
  );
}

/** A sun - the light-theme handle (shown while the dark theme is active). */
function Sun() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="4.6" fill="currentColor" />
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5 5l1.7 1.7M17.3 17.3 19 19M19 5l-1.7 1.7M6.7 17.3 5 19" />
      </g>
    </svg>
  );
}

/** A bell - the notifications handle (only rendered while signed in). */
function Bell() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M12 3.2a6 6 0 0 1 6 6c0 3.2.9 4.8 1.7 5.8.5.7 0 1.8-1 1.8H5.3c-1 0-1.5-1.1-1-1.8.8-1 1.7-2.6 1.7-5.8a6 6 0 0 1 6-6Z"
        fill="currentColor"
      />
      <path d="M9.8 19.2a2.3 2.3 0 0 0 4.4 0Z" fill="currentColor" />
    </svg>
  );
}

/** A small person - the account handle. */
function Person() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="8" r="4" fill="currentColor" />
      <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" stroke="currentColor" strokeWidth="2.2" fill="none" />
    </svg>
  );
}

export default function NavBar({ user, onSignedOut, theme = 'light', onToggleTheme, unreadCount = 0 }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const narrow = useIsNarrow();
  const phone = useIsPhone();
  // null = both lists closed. 'pages' = the three-lines list, 'account' = the person list.
  const [open, setOpen] = useState(null);
  const barRef = useRef(null);
  const location = useLocation();

  async function signOut() {
    setBusy(true);
    setNote('');
    try {
      await logout();
      onSignedOut();
      setNote('You are signed out.');
    } catch (problem) {
      setNote(problem.message);
    } finally {
      setBusy(false);
    }
  }

  // Any navigation closes an open list, so the next page never starts with a menu
  // hanging over it.
  useEffect(() => setOpen(null), [location.pathname]);

  // Escape closes the list (same as tapping outside it).
  useEffect(() => {
    if (open === null) return undefined;

    function onKeyDown(event) {
      if (event.key === 'Escape') setOpen(null);
    }
    function onPointerDown(event) {
      if (barRef.current && !barRef.current.contains(event.target)) setOpen(null);
    }

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  // ----- the page list (centre row on wide windows, panel on narrow ones) ---------------
  const pageLinks = [
    { to: '/timeline', end: true, label: 'Timeline' },
    { to: '/about', end: false, label: 'About' },
    // The accessible name must match the visible text (Lighthouse
    // label-content-name-mismatch) - so the link is simply 'Admin'.
    ...(user?.role === 'admin' ? [{ to: '/admin', end: false, label: 'Admin' }] : []),
  ];

  const wideLinks = (
    <Links>
      {pageLinks.map((link) => (
        <li key={link.to}>
          <Tab key={`${link.to}@${location.pathname}`} to={link.to} end={link.end}>
            {link.label}
          </Tab>
        </li>
      ))}
    </Links>
  );

  const pagesPanel = (
    <Panel id="meowlog-pages-menu" aria-label="Pages">
      {pageLinks.map((link) => (
        <li key={link.to}>
          <PanelTab to={link.to} end={link.end}>
            {link.label}
          </PanelTab>
        </li>
      ))}
    </Panel>
  );

  // ----- the account list every person control opens -------------------------------------
  const accountPanel = user ? (
    <Panel id="meowlog-account-menu" aria-label="Account">
      <li>
        <PanelHandle>Signed in as @{user.username}</PanelHandle>
      </li>
      <li>
        {/* The user's own public page: followers/following counts and their
            posts, exactly what any visitor sees at /u/<name>. */}
        <PanelTab to={`/u/${encodeURIComponent(user.username)}`}>My profile</PanelTab>
      </li>
      <li>
        <PanelTab to="/notifications" aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}>
          Notifications{unreadCount > 0 ? ` · ${unreadCount} new` : ''}
        </PanelTab>
      </li>
      <li>
        <PanelTab to="/me">My posts</PanelTab>
      </li>
      <li>
        <PanelTab to="/settings">Settings</PanelTab>
      </li>
      <li>
        <PanelAction type="button" onClick={signOut} disabled={busy}>
          {busy ? 'Signing out…' : 'Sign out'}
        </PanelAction>
      </li>
    </Panel>
  ) : (
    <Panel id="meowlog-account-menu" aria-label="Account">
      <li>
        <PanelTab to="/signin">Sign in</PanelTab>
      </li>
      <li>
        <PanelTab to="/register">Create account</PanelTab>
      </li>
    </Panel>
  );

  const openAccount = () => setOpen(open === 'account' ? null : 'account');

  return (
    <>
    <Bar aria-label="Main navigation" ref={barRef}>
      <Brand to="/">
        <CatBalloon />
        <span>MeowLog</span>
      </Brand>

      {/* Wide: page links in the middle. Narrow: nothing in the middle at all. */}
      {!narrow && wideLinks}

      <Right>
        {onToggleTheme && (
          <IconButton
            type="button"
            aria-label={theme === 'dark' ? 'Switch to the light theme' : 'Switch to the dark theme'}
            onClick={onToggleTheme}
          >
            {theme === 'dark' ? <Sun /> : <Moon />}
          </IconButton>
        )}
        {user && (
          <BellLink
            to="/notifications"
            aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
          >
            <BellRinger key={`ring-${unreadCount}`} $ring={unreadCount > 0}>
              <Bell />
            </BellRinger>
            {unreadCount > 0 && (
              <UnreadDot key={`dot-${unreadCount}`} aria-hidden="true">
                {unreadCount > 9 ? '9+' : unreadCount}
              </UnreadDot>
            )}
          </BellLink>
        )}
        {narrow ? (
          <>
            <IconButton
              type="button"
              aria-label="Account menu"
              aria-expanded={open === 'account'}
              aria-controls="meowlog-account-menu"
              onClick={openAccount}
            >
              <Person />
            </IconButton>
            <IconButton
              type="button"
              aria-label="Pages menu"
              aria-expanded={open === 'pages'}
              aria-controls="meowlog-pages-menu"
              onClick={() => setOpen(open === 'pages' ? null : 'pages')}
            >
              <Hamburger />
            </IconButton>
          </>
        ) : (
          <Pill
            type="button"
            aria-expanded={open === 'account'}
            aria-controls="meowlog-account-menu"
            onClick={openAccount}
          >
            <Person />
            <span>{user ? `@${user.username}` : 'Sign in'}</span>
          </Pill>
        )}
      </Right>

      {narrow && open === 'pages' && pagesPanel}
      {open === 'account' && accountPanel}

      {note && <Note role="status">{note}</Note>}
    </Bar>

    {/* Phone only: the same destinations a thumb can reach. It sits OUTSIDE the
        top bar's nav element - nested navigation landmarks confuse assistive
        tech, and the PWA harness counts links inside the main nav. Visible text
        under each glyph is the accessible name; the glyph spans are decoration
        and stay aria-hidden. */}
    {phone && (
      <BottomBar aria-label="Phone navigation">
        <BottomTab key={`tl@${location.pathname}`} to="/timeline" end>
          <BottomGlyph aria-hidden="true">🐾</BottomGlyph>
          Timeline
        </BottomTab>
        <BottomTab key={`ab@${location.pathname}`} to="/about">
          <BottomGlyph aria-hidden="true">🧭</BottomGlyph>
          About
        </BottomTab>
        <BottomTab key={`nt@${location.pathname}`} to="/notifications">
          <BottomGlyph aria-hidden="true">🔔</BottomGlyph>
          Alerts
        </BottomTab>
        <BottomTab key={`me@${location.pathname}`} to={user ? '/me' : '/signin'}>
          <BottomGlyph aria-hidden="true">🐈</BottomGlyph>
          {user ? 'My posts' : 'Sign in'}
        </BottomTab>
      </BottomBar>
    )}
    </>
  );
}
