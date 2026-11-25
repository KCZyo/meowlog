// =====================================================================================
// frontend/src/pages/PostPage.jsx  (route "/p/:id")
// -------------------------------------------------------------------------------------
// One post on its own, reachable by a stable link. Unknown id gets its own sentence.
// Deleting here takes you back to the timeline, because this post no longer exists.
// =====================================================================================

import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import PostList from '../components/PostList.jsx';
import CommentThread from '../components/CommentThread.jsx';
import StatusMessage from '../components/StatusMessage.jsx';
import { getPost } from '../api.js';

export default function PostPage({ user }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [post, setPost] = useState(null); // null = still loading
  const [error, setError] = useState('');

  useEffect(() => {
    let pageStillOpen = true;
    setPost(null);
    setError('');
    getPost(id)
      .then((loaded) => {
        if (pageStillOpen) {
          setPost(loaded);
        }
      })
      .catch((problem) => {
        if (!pageStillOpen) {
          return;
        }
        setError(
          problem.status === 404
            ? `There is no post with the number ${id} - it may have been deleted.`
            : problem.message
        );
      });
    return () => {
      pageStillOpen = false;
    };
  }, [id]);

  return (
    <section>
      <h1>Post</h1>

      {error && (
        <>
          <StatusMessage variant="error">{error}</StatusMessage>
          <p>
            <Link to="/">Back to the timeline</Link>
          </p>
        </>
      )}

      {!error && post === null && <StatusMessage variant="loading">Loading the post…</StatusMessage>}

      {!error && post !== null && (
        <PostList posts={[post]} user={user} onDeleted={() => navigate('/', { replace: true })} />
      )}

      {!error && post !== null && <CommentThread postId={post.id} user={user} />}
    </section>
  );
}
