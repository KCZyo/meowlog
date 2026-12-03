// =====================================================================================
// frontend/src/pages/MePage.jsx  (route "/me")
// -------------------------------------------------------------------------------------
// The signed-in visitor's own posts, ready to edit or delete. Nobody is signed in: the
// route sends them to sign in, and the place they came from is remembered. While the
// session is still being read, nothing is claimed either way.
// =====================================================================================

import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import styled from '@emotion/styled';
import Composer from '../components/Composer.jsx';
import PostList from '../components/PostList.jsx';
import StatusMessage from '../components/StatusMessage.jsx';
import Avatar from '../components/Avatar.jsx';
import { getUser } from '../api.js';

// Same handle + stats language as the public profile page: the user reaches
// their own followers/following lists from here exactly the way a visitor does.
const Handle = styled.h1`
  display: flex;
  align-items: center;
  gap: 12px;
`;

const Stats = styled.p`
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  color: var(--meow-muted);
  font-size: 0.9rem;

  a {
    color: var(--meow-primary);
    font-weight: 700;
  }
`;

// Review 2026-12-03, task 2: the composer on this page is the timeline's own, so
// the MeowAssist flag has to travel through here too or the "Shorten with
// MeowAssist" button only appears on /timeline.
export default function MePage({ user, sessionLoaded, assistAvailable = false }) {
  const [posts, setPosts] = useState(null);
  const [stats, setStats] = useState(null); // {followers, following}
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) {
      return undefined;
    }
    let pageStillOpen = true;
    setPosts(null);
    setStats(null);
    setError('');
    getUser(user.username)
      .then((profile) => {
        if (pageStillOpen) {
          setPosts(profile.posts);
          setStats({ followers: profile.followers ?? 0, following: profile.following ?? 0 });
        }
      })
      .catch((problem) => {
        if (pageStillOpen) {
          setError(problem.message);
        }
      });
    return () => {
      pageStillOpen = false;
    };
  }, [user]);

  function postCreated(post) {
    setPosts((current) => [post, ...(current ?? [])]);
  }

  if (!sessionLoaded) {
    return (
      <section>
        <h1>My posts</h1>
        <StatusMessage variant="loading">Checking your session…</StatusMessage>
      </section>
    );
  }

  if (!user) {
    return <Navigate to="/signin" state={{ from: '/me' }} replace />;
  }

  return (
    <section>
      <Handle>
        <Avatar username={user.username} size={52} />
        <span>My posts</span>
      </Handle>
      {stats !== null && (
        <Stats>
          <span>
            <Link to={`/u/${encodeURIComponent(user.username)}/followers`}>{stats.followers}</Link>{' '}
            followers
          </span>
          <span>
            <Link to={`/u/${encodeURIComponent(user.username)}/following`}>{stats.following}</Link>{' '}
            following
          </span>
          <span>
            <Link to={`/u/${encodeURIComponent(user.username)}`}>View my public profile</Link>
          </span>
        </Stats>
      )}
      <p>These are the posts you can edit or delete - the same ones on the timeline.</p>

      {/* Posting from your own page: the same composer as the timeline, so
          "My posts" is a complete home for your own content - create here,
          edit/delete below. */}
      <Composer onCreated={postCreated} assistAvailable={assistAvailable} draftOwnerId={user.id} />

      {error && <StatusMessage variant="error">{error}</StatusMessage>}
      {!error && posts === null && <StatusMessage variant="loading">Loading your posts…</StatusMessage>}
      {!error && posts !== null && posts.length === 0 && (
        <StatusMessage variant="empty">You have not posted anything yet. Use the composer above to write your first post.</StatusMessage>
      )}
      {!error && posts !== null && posts.length > 0 && (
        <PostList
          posts={posts}
          user={user}
          onDeleted={(removed) => setPosts((current) => (current ?? []).filter((p) => p.id !== removed.id))}
        />
      )}
    </section>
  );
}
