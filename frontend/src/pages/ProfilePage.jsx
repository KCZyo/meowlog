// =====================================================================================
// frontend/src/pages/ProfilePage.jsx  (route "/u/:username")
// -------------------------------------------------------------------------------------
// One account's posts, newest first. An unknown name gets its own sentence - it is not
// treated as "this account has no posts".
// =====================================================================================

import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import PostList from '../components/PostList.jsx';
import StatusMessage from '../components/StatusMessage.jsx';
import { getUser } from '../api.js';

export default function ProfilePage({ user }) {
  const { username } = useParams();
  const [posts, setPosts] = useState(null); // null = still loading
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let pageStillOpen = true;
    setPosts(null);
    setError('');
    getUser(username)
      .then((profile) => {
        if (pageStillOpen) {
          setPosts(profile.posts);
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

  return (
    <section>
      <h1>@{username}</h1>

      {error && (
        <>
          <StatusMessage variant="error">{error}</StatusMessage>
          {problemIsRetryable(error) && (
            <button type="button" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
          )}
          <p>
            <Link to="/">Back to the timeline</Link>
          </p>
        </>
      )}

      {!error && posts === null && <StatusMessage variant="loading">Loading this profile…</StatusMessage>}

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
