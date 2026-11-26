// =====================================================================================
// frontend/src/pages/TagPage.jsx  (route "/tag/:tag")
// -------------------------------------------------------------------------------------
// Every post carrying one hashtag, newest first, same five-at-a-time cursor pages as
// the timeline. The server normalises tags (lower case, no '#'), so #Cats and #cats
// open this same page. An unknown tag is not treated as an error - it shows the empty
// state, which is the honest answer: nothing carries that tag yet.
// =====================================================================================

import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import PostList from '../components/PostList.jsx';
import StatusMessage from '../components/StatusMessage.jsx';
import { getTagPosts } from '../api.js';

export default function TagPage({ user }) {
  const { tag } = useParams();
  const [posts, setPosts] = useState(null); // null = still loading
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let pageStillOpen = true;
    setPosts(null);
    setError('');
    setHasOlder(false);
    getTagPosts(tag)
      .then((page) => {
        if (pageStillOpen) {
          setPosts(page.posts);
          setHasOlder(page.hasOlder);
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
  }, [tag, attempt]);

  function appendOlderPage() {
    if (loadingMore || !hasOlder || posts === null || posts.length === 0) {
      return;
    }
    setLoadingMore(true);
    setError('');
    const oldest = posts[posts.length - 1];
    getTagPosts(tag, { before: oldest.createdAt, beforeId: oldest.id })
      .then((page) => {
        setPosts((current) => [...(current ?? []), ...page.posts]);
        setHasOlder(page.hasOlder);
      })
      .catch((problem) => setError(problem.message))
      .finally(() => setLoadingMore(false));
  }

  return (
    <section>
      <h1>Posts tagged #{tag}</h1>
      <p>
        Anyone can bring posts together by writing <code>#tag</code> in a post; the
        server keeps tags lower-cased, so every spelling of a tag meets on this page.
      </p>

      {error && (
        <>
          <StatusMessage variant="error">{error}</StatusMessage>
          <button type="button" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </>
      )}

      {!error && posts === null && <StatusMessage variant="loading">Loading this tag…</StatusMessage>}

      {!error && posts !== null && posts.length === 0 && (
        <StatusMessage variant="empty">
          No post carries #{tag} yet. Write one on the <Link to="/timeline">timeline</Link> to start it.
        </StatusMessage>
      )}

      {!error && posts !== null && posts.length > 0 && (
        <>
          <PostList
            posts={posts}
            user={user}
            onDeleted={(removed) => setPosts((current) => (current ?? []).filter((p) => p.id !== removed.id))}
          />
          {hasOlder && (
            <button type="button" onClick={appendOlderPage} disabled={loadingMore}>
              {loadingMore ? 'Loading…' : 'Older posts'}
            </button>
          )}
        </>
      )}
    </section>
  );
}
