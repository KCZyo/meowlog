// =====================================================================================
// frontend/src/pages/EditPostPage.jsx  (route "/p/:id/edit")
// -------------------------------------------------------------------------------------
// The edit form. The API refuses to save a post you do not own (403) and to update a
// post that has been deleted (404), so the messages below mirror those outcomes instead
// of trying to prevent them in the browser.
// =====================================================================================

import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import PostEditor from '../components/PostEditor.jsx';
import StatusMessage from '../components/StatusMessage.jsx';
import { getPost, updatePost } from '../api.js';

export default function EditPostPage({ user }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [post, setPost] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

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
        if (pageStillOpen) {
          setError(
            problem.status === 404
              ? `There is no post with the number ${id} - it may have been deleted.`
              : problem.message
          );
        }
      });
    return () => {
      pageStillOpen = false;
    };
  }, [id]);

  const isAuthor = Boolean(post && user && user.username === post.username);

  async function save(content) {
    setSaving(true);
    setError('');
    try {
      await updatePost(id, content);
      navigate(`/p/${id}`, { replace: true }); // the post page refetches the saved text
    } catch (problem) {
      setError(problem.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section>
      <h1>Edit post</h1>

      {error && (
        <>
          <StatusMessage variant="error">{error}</StatusMessage>
          <p>
            <Link to="/">Back to the timeline</Link>
          </p>
        </>
      )}

      {!error && post === null && <StatusMessage variant="loading">Loading the post…</StatusMessage>}

      {!error && post !== null && !user && (
        <>
          <StatusMessage variant="info">
            <Link to="/signin">Sign in</Link> to edit this post - only its author can change it.
          </StatusMessage>
          <p>
            <Link to={`/p/${id}`}>Read the post instead</Link>
          </p>
        </>
      )}

      {!error && post !== null && user && !isAuthor && (
        <>
          <StatusMessage variant="error">Only @{post.username} can edit this post.</StatusMessage>
          <p>
            <Link to={`/p/${id}`}>Read the post instead</Link>
          </p>
        </>
      )}

      {!error && post !== null && isAuthor && (
        <PostEditor
          initialContent={post.content}
          submitLabel="Save changes"
          submitting={saving}
          onSubmit={save}
          onCancel={() => navigate(`/p/${id}`)}
        />
      )}
    </section>
  );
}
