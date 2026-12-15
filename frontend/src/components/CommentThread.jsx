// =====================================================================================
// frontend/src/components/CommentThread.jsx  (used by the single-post page)
// -------------------------------------------------------------------------------------
// The replies under one post. Reading is public; writing needs a session, and the
// same 280-code-point rule as a post applies (the server re-checks it). The list is
// oldest-first, so a thread reads top-down. Like comments, there is no edit - a
// comment is a remark, not a document.
// =====================================================================================

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import styled from '@emotion/styled';
import StatusMessage from './StatusMessage.jsx';
import { getComments, addComment, deleteComment } from '../api.js';
import { MAX_POST_LENGTH, countCodePoints } from '../constants.js';
import { formatDateTime } from './PostCard.jsx';
import MentionText from './MentionText.jsx';

const Item = styled.article`
  background: var(--meow-background);
  border: 2px solid var(--meow-line);
  border-radius: var(--meow-radius);
  padding: 10px 12px;
  margin: 0 0 8px;
`;

const Head = styled.div`
  display: flex;
  gap: 8px;
  justify-content: space-between;
  align-items: baseline;
  font-size: 0.85rem;
  margin-bottom: 4px;
`;

const Body = styled.p`
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
`;

const Remove = styled.button`
  border: none;
  background: none;
  color: var(--meow-muted);
  font: inherit;
  font-size: 0.78rem;
  cursor: pointer;
  padding: 0;

  &:hover { color: var(--meow-error); }
`;

// The timestamp and the Delete control share one line inside Head. A bare span
// rendered them glued together ("09:01Delete"); inline-flex with a gap keeps
// the baseline alignment Head expects and gives the pair readable spacing.
const Meta = styled.span`
  display: inline-flex;
  gap: 8px;
  align-items: baseline;
`;

const Form = styled.form`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;

  input {
    flex: 1;
    min-width: 200px;
    padding: 9px 12px;
    border: 2px solid var(--meow-line);
    border-radius: var(--meow-radius);
    background: var(--meow-surface);
    color: var(--meow-text);
    font: inherit;
  }

  button {
    padding: 9px 14px;
    border: 2px solid var(--meow-primary);
    border-radius: var(--meow-radius);
    background: var(--meow-primary);
    color: var(--meow-on-primary);
    font: inherit;
    font-weight: 600;
    cursor: pointer;

    &:disabled { opacity: 0.6; cursor: not-allowed; }
  }
`;

export default function CommentThread({ postId, user }) {
  const [comments, setComments] = useState(null); // null = loading
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const [removingId, setRemovingId] = useState(null);

  useEffect(() => {
    let pageStillOpen = true;
    setComments(null);
    setError('');
    getComments(postId)
      .then((loaded) => { if (pageStillOpen) setComments(loaded); })
      .catch((problem) => { if (pageStillOpen) setError(problem.message); });
    return () => { pageStillOpen = false; };
  }, [postId]);

  const tooLong = countCodePoints(draft) > MAX_POST_LENGTH;

  async function removeComment(commentId) {
    // Same confirm() pattern as deleting a post: irreversible, so one guard is enough.
    if (!window.confirm('Delete this comment? It is gone for everyone.')) return;
    setRemovingId(commentId);
    setNotice('');
    try {
      await deleteComment(postId, commentId);
      setComments((current) => (current ?? []).filter((c) => c.id !== commentId));
    } catch (problem) {
      setNotice(problem.message);
    } finally {
      setRemovingId(null);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (tooLong || sending || draft.trim() === '') return;
    setSending(true);
    setNotice('');
    try {
      await addComment(postId, draft.trim());
      setDraft('');
      const fresh = await getComments(postId);
      setComments(fresh);
    } catch (problem) {
      setNotice(problem.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <section aria-label="Comments">
      <h2>Comments</h2>

      {error && <StatusMessage variant="error">{error}</StatusMessage>}
      {notice && <StatusMessage variant="error">{notice}</StatusMessage>}

      {!error && comments === null && <StatusMessage variant="loading">Loading comments…</StatusMessage>}
      {!error && comments !== null && comments.length === 0 && (
        <StatusMessage variant="empty">No comments yet.</StatusMessage>
      )}

      {!error && comments !== null && comments.map((comment) => (
        <Item key={comment.id}>
          <Head>
            <Link to={`/u/${encodeURIComponent(comment.username)}`}><strong>@{comment.username}</strong></Link>
            <Meta>
              <time dateTime={comment.createdAt.replace(' ', 'T') + 'Z'}>{formatDateTime(comment.createdAt)}</time>
              {comment.mine && (
                <Remove type="button" disabled={removingId === comment.id}
                        onClick={() => removeComment(comment.id)}>
                  {removingId === comment.id ? 'Deleting…' : 'Delete'}
                </Remove>
              )}
            </Meta>
          </Head>
          <Body><MentionText text={comment.content} /></Body>
        </Item>
      ))}

      {user ? (
        <Form onSubmit={submit}>
          <label className="visually-hidden" htmlFor={`comment-${postId}`}>
            Write a comment, up to {MAX_POST_LENGTH} characters
          </label>
          <input
            id={`comment-${postId}`}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Reply politely…"
            maxLength={600}
          />
          <button type="submit" disabled={tooLong || sending || draft.trim() === ''}>
            {sending ? 'Sending…' : 'Comment'}
          </button>
        </Form>
      ) : (
        <StatusMessage variant="info">
          <Link to="/signin">Sign in</Link> to leave a comment.
        </StatusMessage>
      )}
    </section>
  );
}
