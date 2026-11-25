// =====================================================================================
// frontend/src/pages/TimelinePage.jsx  (route "/")
// -------------------------------------------------------------------------------------
// Composer on top, then every post newest first. Loading, empty and error each have
// their own sentence, and the error copy offers a way to try again.
// =====================================================================================

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Composer from '../components/Composer.jsx';
import PostList from '../components/PostList.jsx';
import StatusMessage from '../components/StatusMessage.jsx';
import { getPosts } from '../api.js';

export default function TimelinePage({ user }) {
  // null means "not loaded yet", an array means "loaded", and an error string means the
  // last attempt failed.
  const [posts, setPosts] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let pageStillOpen = true;
    setPosts(null);
    setError('');
    getPosts()
      .then((loaded) => {
        if (pageStillOpen) {
          setPosts(loaded);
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
  }, [attempt]);

  function postCreated(post) {
    setPosts((current) => [post, ...(current ?? [])]);
  }

  return (
    <section>
      <h1>Timeline</h1>
      <p>Everyone shares one timeline. A post is at most 280 characters, emoji included.</p>

      {user ? (
        <Composer onCreated={postCreated} />
      ) : (
        <StatusMessage variant="info">
          <Link to="/signin">Sign in</Link> or <Link to="/register">create an account</Link> to add your own post.
        </StatusMessage>
      )}

      {error && (
        <>
          <StatusMessage variant="error">{error}</StatusMessage>
          <button type="button" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </>
      )}

      {!error && posts === null && <StatusMessage variant="loading">Loading posts…</StatusMessage>}

      {!error && posts !== null && posts.length === 0 && (
        <StatusMessage variant="empty">No posts on the timeline yet. Be the first one.</StatusMessage>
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
