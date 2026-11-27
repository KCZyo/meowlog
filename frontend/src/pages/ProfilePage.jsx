// =====================================================================================
// frontend/src/pages/ProfilePage.jsx  (route "/u/:username")
// -------------------------------------------------------------------------------------
// One account's posts, newest first, plus the follow edge: follower/following counts
// ride along on the profile answer, and Follow/Unfollow is the one write a visitor can
// make here. The button state comes from the server's followedByViewer flag, never
// guessed client-side; the server re-checks ownership of the edge on every call.
// An unknown name gets its own sentence - it is not treated as "this account has no posts".
// =====================================================================================

import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import styled from '@emotion/styled';
import PostList from '../components/PostList.jsx';
import StatusMessage from '../components/StatusMessage.jsx';
import Avatar from '../components/Avatar.jsx';
import { getUser, followUser, unfollowUser } from '../api.js';

// Handle + avatar share one line, the way the timeline card lays an author out.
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

const FollowButton = styled.button`
  margin: 0 0 var(--meow-gap);
  padding: 8px 18px;
  border-radius: 999px;
  border: 2px solid var(--meow-accent);
  background: ${(props) => (props.$following ? 'var(--meow-surface)' : 'var(--meow-accent)')};
  color: ${(props) => (props.$following ? 'var(--meow-primary)' : 'var(--meow-on-accent)')};
  font: inherit;
  font-weight: 700;
  cursor: pointer;

  &:hover { filter: brightness(0.96); }
  &:disabled { opacity: 0.6; cursor: default; }
`;

export default function ProfilePage({ user }) {
  const { username } = useParams();
  const [posts, setPosts] = useState(null); // null = still loading
  const [stats, setStats] = useState(null); // {followers, following, followedByViewer}
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [followBusy, setFollowBusy] = useState(false);
  const [followError, setFollowError] = useState('');

  useEffect(() => {
    let pageStillOpen = true;
    setPosts(null);
    setStats(null);
    setError('');
    getUser(username)
      .then((profile) => {
        if (pageStillOpen) {
          setPosts(profile.posts);
          setStats({
            followers: profile.followers ?? 0,
            following: profile.following ?? 0,
            followedByViewer: profile.followedByViewer === true,
          });
        }
      })
      .catch((problem) => {
        if (!pageStillOpen) {
          return;
        }
        // 404 means the account does not exist; anything else is a connection or server problem.
        setError(
          problem.status === 404
            ? `There is no MeowLog account called "${username}".`
            : problem.message
        );
      });
    return () => {
      pageStillOpen = false;
    };
  }, [username, attempt]);

  async function toggleFollow() {
    if (followBusy || stats === null) return;
    setFollowBusy(true);
    setFollowError('');
    const wasFollowing = stats.followedByViewer;
    try {
      // Optimistic like the like-button: flip first, the answer confirms.
      setStats((current) => ({
        ...current,
        followedByViewer: !wasFollowing,
        followers: current.followers + (wasFollowing ? -1 : 1),
      }));
      const answer = wasFollowing ? await unfollowUser(username) : await followUser(username);
      setStats((current) => ({ ...current, followedByViewer: answer.following === true }));
    } catch (problem) {
      setStats((current) => ({
        ...current,
        followedByViewer: wasFollowing,
        followers: current.followers + (wasFollowing ? 1 : -1),
      }));
      setFollowError(problem.message);
    } finally {
      setFollowBusy(false);
    }
  }

  const isSelf = Boolean(user && user.username === username);

  return (
    <section>
      <Handle>
        <Avatar username={username} size={52} />
        <span>@{username}</span>
      </Handle>

      {error && (
        <>
          <StatusMessage variant="error">{error}</StatusMessage>
          {problemIsRetryable(error) && (
            <button type="button" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
          )}
          <p>
            <Link to="/timeline">Back to the timeline</Link>
          </p>
        </>
      )}

      {!error && posts === null && <StatusMessage variant="loading">Loading this profile…</StatusMessage>}

      {!error && posts !== null && stats !== null && (
        <>
          <Stats>
            <span>
              <Link to={`/u/${encodeURIComponent(username)}/followers`}>{stats.followers}</Link>{' '}
              followers
            </span>
            <span>
              <Link to={`/u/${encodeURIComponent(username)}/following`}>{stats.following}</Link>{' '}
              following
            </span>
          </Stats>

          {user && !isSelf && (
            <>
              <FollowButton
                type="button"
                $following={stats.followedByViewer}
                onClick={toggleFollow}
                disabled={followBusy}
                aria-pressed={stats.followedByViewer}
              >
                {stats.followedByViewer ? 'Following' : `Follow @${username}`}
              </FollowButton>
              {followError && (
                <StatusMessage variant="error">{followError}</StatusMessage>
              )}
            </>
          )}
          {user && isSelf && (
            <p>
              This is you. The <Link to="/timeline">Following tab</Link> on the timeline shows
              posts from the accounts you follow.
            </p>
          )}
        </>
      )}

      {!error && posts !== null && posts.length === 0 && (
        <StatusMessage variant="empty">@{username} has not posted anything yet.</StatusMessage>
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

/** A missing account is final, so no "Try again" button for it. */
function problemIsRetryable(message) {
  return !message.startsWith('There is no MeowLog account');
}
