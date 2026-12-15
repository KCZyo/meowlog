// =====================================================================================
// frontend/src/App.jsx
// -------------------------------------------------------------------------------------
// Holds the single piece of application-wide state - who is signed in - in component
// state, passes it down as props and defines the routes of the SPA. The Emotion
// theme below simply re-exports the palette that global.css defines as custom
// properties, so the colours are still written in exactly one place.
// =====================================================================================

import { useCallback, useEffect, useState } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { ThemeProvider } from '@emotion/react';
import styled from '@emotion/styled';
import NavBar from './components/NavBar.jsx';
import AssistDock from './components/AssistDock.jsx';
import StatusMessage from './components/StatusMessage.jsx';
import { getSession } from './api.js';
import TimelinePage from './pages/TimelinePage.jsx';
import WelcomePage from './pages/WelcomePage.jsx';
import SignInPage from './pages/SignInPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import AboutPage from './pages/AboutPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import MePage from './pages/MePage.jsx';
import PostPage from './pages/PostPage.jsx';
import EditPostPage from './pages/EditPostPage.jsx';
import AdminPage from './pages/AdminPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import VerifyEmailPage from './pages/VerifyEmailPage.jsx';
import ForgotPasswordPage from './pages/ForgotPasswordPage.jsx';
import TagPage from './pages/TagPage.jsx';
import NotificationsPage from './pages/NotificationsPage.jsx';
import FollowListPage from './pages/FollowListPage.jsx';
import ResetPasswordPage from './pages/ResetPasswordPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';

const theme = {
  background: 'var(--meow-background)',
  text: 'var(--meow-text)',
  primary: 'var(--meow-primary)',
  accent: 'var(--meow-accent)',
  surface: 'var(--meow-surface)',
  error: 'var(--meow-error)',
  muted: 'var(--meow-muted)',
  line: 'var(--meow-line)',
  radius: 'var(--meow-radius)',
  gap: 'var(--meow-gap)',
};

// The navigation is a full-width bar pinned to the top of every page; the reading
// column sits centred underneath it at every screen size. The logo inside the bar
// stays at the far left.
const Shell = styled.div`
  display: flex;
  flex-direction: column;
  min-height: 100vh;
`;

const Content = styled.main`
  flex: 1;
  width: 100%;
  max-width: 680px;
  margin: 0 auto;
  padding: var(--meow-gap);

  /* Route change: the column slides up into place. The JSX keys this element
     on the pathname, so React re-mounts it per navigation and the entrance
     plays every time - switching pages stops reading as a hard swap.
     transform + opacity only: no layout shift, and global.css flattens the
     whole thing for prefers-reduced-motion. */
  animation: meow-page-in 0.26s ease-out;

  /* The phone bottom bar is position:fixed, so the last card on a page would
     hide behind it without reserved space. Matches NavBar's PHONE_WIDTH. */
  @media (max-width: 640px) {
    padding-bottom: 88px;
  }
`;

const OfflineNotice = styled.p`
  margin: 0 0 var(--meow-gap);
  padding: 10px 14px;
  border: 2px solid var(--meow-accent);
  border-radius: var(--meow-radius);
  background: var(--meow-surface);
  font-weight: 600;
`;

/**
 * Theme: a stored preference wins; with none stored the app follows the system's
 * prefers-color-scheme. The choice is written back to localStorage (per device) and
 * applied as data-theme on <html>, which flips the CSS custom properties in
 * global.css. Components never pick colours themselves, so nothing else changes.
 */
const THEME_KEY = 'meowlog-theme';

function initialTheme() {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    /* private mode can block storage - fall through to the system preference */
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export default function App() {
  const location = useLocation(); // drives the page-change animation key
  const [user, setUser] = useState(null);
  // MeowAssist visibility: the session answer carries whether this deployment
  // has a model configured; the controls stay hidden until it says so.
  const [assistAvailable, setAssistAvailable] = useState(false);
  // Unread bell count, carried from the session answer. Delivering the
  // notifications page clears it here too, so the nav never shows a stale dot.
  const [unreadCount, setUnreadCount] = useState(0);
  // Stable identity: an inline arrow prop would re-trigger NotificationsPage's
  // fetch effect on every parent render, and the second (already-read) answer
  // would clobber the first page of notifications.
  const handleNotificationsDelivered = useCallback(() => setUnreadCount(0), []);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  // (the word `theme` is Emotion's prop name - this state is the *name* of the
  // active palette, so it keeps a distinct name and never shadows the theme object)
  const [themeName, setThemeName] = useState(initialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = themeName;
    // The install/browser chrome follows too: theme-color is rewritten to match.
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', themeName === 'dark' ? '#241b15' : '#5d4037');
    try {
      localStorage.setItem(THEME_KEY, themeName);
    } catch {
      /* not fatal: the theme still works, it just does not survive a reload */
    }
  }, [themeName]);

  const toggleTheme = () => setThemeName((current) => (current === 'dark' ? 'light' : 'dark'));

  // Who is signed in? Asked once when the app starts; every page gets the answer as a
  // prop so nothing has to ask twice.
  useEffect(() => {
    getSession()
      .then((session) => {
          setUser(session.user);
          setAssistAvailable(session.assistAvailable === true);
          setUnreadCount((session.user && session.unreadNotifications) || 0);
        })
      .catch(() => setUser(null))
      .finally(() => setSessionLoaded(true));
  }, []);

  // Review 2026-12-03, task 2: the sign-in/sign-up pages only hand over the account
  // object, which carries no unread-notification count — so after signing in from
  // /signin or finishing /verify-email the bell stayed at 0 until a full page
  // reload. Every page that signs somebody in comes through here instead: take the
  // account they hand us right away, then ask the session endpoint once more so the
  // bell count (and the assist availability flag) arrive with the fresh session.
  function handleSignedIn(account) {
    setUser(account);
    getSession()
      .then((session) => {
        if (session.user) {
          setUser(session.user);
          setAssistAvailable(session.assistAvailable === true);
          setUnreadCount(session.unreadNotifications || 0);
        }
      })
      .catch(() => {
        /* the account they handed us still stands; the bell just stays quiet */
      });
  }

  // Keeps the offline banner in step with the browser.
  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  return (
    <ThemeProvider theme={theme}>
      <Shell>
        <a className="visually-hidden" href="#main-content">
          Skip to main content
        </a>
        <NavBar user={user} onSignedOut={() => { setUser(null); setUnreadCount(0); }} theme={themeName} onToggleTheme={toggleTheme} unreadCount={unreadCount} />
        <Content key={location.pathname}>
          {!online && (
            <OfflineNotice role="status">
              You are offline. The pages you have already opened still work, but MeowLog
              cannot load new posts or publish anything until the connection is back.
            </OfflineNotice>
          )}
          <div id="main-content">
            <Routes>
              {/* Front door: signed-in users land on the timeline, everyone else on the
                  welcome card. While the session is still being asked about, a signed-in
                  device never flashes the wrong door. */}
              <Route
                path="/"
                element={
                  user ? (
                    <TimelinePage user={user} assistAvailable={assistAvailable} />
                  ) : sessionLoaded ? (
                    <WelcomePage />
                  ) : (
                    <StatusMessage variant="loading">Waking the cats…</StatusMessage>
                  )
                }
              />
              <Route path="/timeline" element={<TimelinePage user={user} assistAvailable={assistAvailable} />} />
              <Route path="/signin" element={<SignInPage onSignedIn={handleSignedIn} />} />
              <Route path="/register" element={<RegisterPage onSignedIn={handleSignedIn} />} />
              <Route path="/verify-email" element={<VerifyEmailPage onSignedIn={handleSignedIn} />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/u/:username" element={<ProfilePage user={user} />} />
              {/* The follow graph lists: two explicit static-suffix routes, so an
                  unknown /u/alex/whatever still falls through to the 404 page. */}
              <Route path="/u/:username/followers" element={<FollowListPage direction="followers" />} />
              <Route path="/u/:username/following" element={<FollowListPage direction="following" />} />
              <Route path="/tag/:tag" element={<TagPage user={user} />} />
              <Route
                path="/notifications"
                element={
                  <NotificationsPage
                    user={user}
                    sessionLoaded={sessionLoaded}
                    onDelivered={handleNotificationsDelivered}
                  />
                }
              />
              <Route
                path="/me"
                // Review 2026-12-03, task 2: /me uses the same Composer as the
                // timeline, so it needs assistAvailable too or the "Shorten with
                // MeowAssist" button vanishes on this page only.
                element={<MePage user={user} sessionLoaded={sessionLoaded} assistAvailable={assistAvailable} />}
              />
              <Route path="/p/:id" element={<PostPage user={user} />} />
              <Route path="/p/:id/edit" element={<EditPostPage user={user} />} />
              <Route
                path="/settings"
                element={
                  <SettingsPage
                    user={user}
                    sessionLoaded={sessionLoaded}
                    onSignedOut={() => setUser(null)}
                    // Review 2026-12-03, task 1: the page reports two-factor flips
                    // back here so App's copy of the account stays correct —
                    // otherwise a trip to /timeline and back would show the stale flag.
                    onTwoFactorChanged={(enabled) =>
                      setUser((current) => (current ? { ...current, twoFactor: enabled } : current))
                    }
                  />
                }
              />
              <Route path="/admin" element={<AdminPage user={user} sessionLoaded={sessionLoaded} />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </div>
        </Content>
        {/* Coco, the MeowAssist help desk, sits in the bottom-right corner of every
            page - but only when somebody is signed in AND this deployment has a
            model configured: the help answers go through the same assist endpoint,
            which needs the session, the CSRF token and the rate limit. */}
        {user && assistAvailable && <AssistDock />}
      </Shell>
    </ThemeProvider>
  );
}
