// =====================================================================================
// frontend/src/pages/MePage.jsx  (route "/me")
// -------------------------------------------------------------------------------------
// The signed-in visitor's own posts, ready to edit or delete. Nobody is signed in: the
// route sends them to sign in, and the place they came from is remembered. While the
// session is still being read, nothing is claimed either way.
// =====================================================================================

import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import PostList from '../components/PostList.jsx';
import StatusMessage from '../components/StatusMessage.jsx';
import { getUser } from '../api.js';

export default function MePage({ user, sessionLoaded }) {
  const [posts, setPosts] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) {
      return undefined;
    }
    let pageStillOpen = true;
    setPosts(null);
    setError('');
    getUser(user.username)
      .then((profile) => {
        if (pageStillOpen) {
          setPosts(profile.posts);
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
      <h1>My posts</h1>
      <p>These are the posts you can edit or delete - the same ones on the timeline.</p>

      {error && <StatusMessage variant="error">{error}</StatusMessage>}
      {!error && posts === null && <StatusMessage variant="loading">Loading your posts…</StatusMessage>}
      {!error && posts !== null && posts.length === 0 && (
        <StatusMessage variant="empty">You have not posted anything yet. The composer on the timeline is the place to start.</StatusMessage>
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
