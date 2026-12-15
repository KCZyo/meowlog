// =====================================================================================
// frontend/src/pages/AdminPage.jsx  (route "/admin")
// -------------------------------------------------------------------------------------
// The moderator panel. The navigation only shows the link when the session reports
// role "admin", but that is decoration: the API answers 403 for anybody else, and
// this page passes that sentence straight through.
//
// What the panel can do mirrors the API exactly: list every post (hidden included),
// hide or restore a post, delete a post. There is deliberately no way to edit the
// text of somebody else's post - an input for it does not exist anywhere, because
// the API has no endpoint for it either.
// =====================================================================================

import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import styled from '@emotion/styled';
import { getAdminPosts, setPostStatus, adminDeletePost } from '../api.js';
import StatusMessage from '../components/StatusMessage.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import { formatDateTime } from '../components/PostCard.jsx';

const Row = styled.article`
  background: var(--meow-surface);
  border: 2px solid var(--meow-line);
  border-left: 6px solid ${(props) => (props.$hidden ? 'var(--meow-error)' : 'var(--meow-accent)')};
  border-radius: var(--meow-radius);
  padding: 12px 16px;
  margin: 0 0 12px;
`;

const RowHead = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 6px;
`;

const Body = styled.p`
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
`;

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
`;

const buttonBase = `
  border-radius: 8px;
  border: 2px solid var(--meow-primary);
  background: var(--meow-primary);
  color: var(--meow-on-primary);
  padding: 6px 12px;
  cursor: pointer;
  font: inherit;
`;

const Secondary = styled.button`
  ${buttonBase}
  background: var(--meow-surface);
  color: var(--meow-primary);
`;

const Danger = styled.button`
  ${buttonBase}
  background: var(--meow-surface);
  color: var(--meow-error);
  border-color: var(--meow-error);

  &:hover { background: var(--meow-danger-soft); }
`;

const StatusTag = styled.strong`
  font-size: 0.8rem;
  letter-spacing: 0.04em;
  color: ${(props) => (props.$hidden ? 'var(--meow-error)' : 'var(--meow-muted)')};
`;

export default function AdminPage({ user, sessionLoaded }) {
  const [posts, setPosts] = useState(null); // null = loading
  const [counts, setCounts] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [marked, setMarked] = useState(null); // post queued for deletion
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!user || user.role !== 'admin') {
      return undefined;
    }
    let pageStillOpen = true;
    setPosts(null);
    setError('');
    getAdminPosts()
      .then((payload) => {
        if (pageStillOpen) {
          setPosts(payload.posts);
          setCounts(payload.counts);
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
  }, [user, attempt]);

  // While the session is being read, claim nothing. An ordinary signed-in visitor
  // is sent to the sign-in page rather than shown a blank admin screen: the server
  // would 403 them anyway, and this keeps the panel out of the way.
  if (!sessionLoaded) {
    return (
      <section>
        <h1>Admin</h1>
        <StatusMessage variant="loading">Checking your session…</StatusMessage>
      </section>
    );
  }
  if (!user) {
    return <Navigate to="/signin" state={{ from: '/admin' }} replace />;
  }
  if (user.role !== 'admin') {
    return (
      <section>
        <h1>Admin</h1>
        <StatusMessage variant="error">
          This area is for moderators only. @{user.username} is an ordinary account.
        </StatusMessage>
        <p>
          <Link to="/">Back to the timeline</Link>
        </p>
      </section>
    );
  }

  async function toggleHidden(post) {
    const target = post.status === 'hidden' ? 'visible' : 'hidden';
    setBusyId(post.id);
    setNotice('');
    try {
      await setPostStatus(post.id, target);
      setPosts((current) => (current ?? []).map((p) => (p.id === post.id ? { ...p, status: target } : p)));
      setCounts((c) => c && { ...c, hidden: c.hidden + (target === 'hidden' ? 1 : -1) });
      setNotice(
        target === 'hidden'
          ? `Post #${post.id} is hidden. It left the timeline; @${post.username} still sees it, marked as hidden.`
          : `Post #${post.id} is visible again.`
      );
    } catch (problem) {
      setNotice(`The status could not be changed: ${problem.message}`);
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDeletion() {
    if (!marked) {
      return;
    }
    setBusyId(marked.id);
    try {
      await adminDeletePost(marked.id);
      setPosts((current) => (current ?? []).filter((p) => p.id !== marked.id));
      setCounts((c) => c && { ...c, total: c.total - 1, hidden: c.hidden - (marked.status === 'hidden' ? 1 : 0) });
      setNotice(`Post #${marked.id} was deleted by the moderator.`);
    } catch (problem) {
      setNotice(`The post could not be deleted: ${problem.message}`);
    } finally {
      setMarked(null);
      setBusyId(null);
    }
  }

  return (
    <section>
      <h1>Admin</h1>
      <p>
        Moderation panel for @{user.username}. Every post is listed here, hidden ones included.
        A post can be hidden, restored, or deleted - but nobody but its author can ever change its text.
      </p>

      {counts && (
        <p role="status">
          {counts.total} posts in total, {counts.hidden} hidden.
        </p>
      )}
      {notice && <StatusMessage variant="info">{notice}</StatusMessage>}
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
        <StatusMessage variant="empty">There are no posts to moderate.</StatusMessage>
      )}

      {!error &&
        posts !== null &&
        posts.map((post) => (
          <Row key={post.id} $hidden={post.status === 'hidden'} aria-label={`Post ${post.id} by ${post.username}`}>
            <RowHead>
              <span>
                <strong>#{post.id}</strong>{' '}
                <Link to={`/u/${encodeURIComponent(post.username)}`}>@{post.username}</Link>
              </span>
              <span>
                <StatusTag as="span" $hidden={post.status === 'hidden'}>
                  {post.status === 'hidden' ? 'HIDDEN' : 'VISIBLE'}
                </StatusTag>
                {' · '}
                <time dateTime={post.createdAt.replace(' ', 'T') + 'Z'}>{formatDateTime(post.createdAt)}</time>
              </span>
            </RowHead>
            <Body>{post.content}</Body>
            <Actions>
              <Secondary type="button" onClick={() => toggleHidden(post)} disabled={busyId === post.id}>
                {busyId === post.id
                  ? 'Working…'
                  : post.status === 'hidden'
                    ? 'Make visible'
                    : 'Hide'}
              </Secondary>
              <Danger type="button" onClick={() => setMarked(post)} disabled={busyId === post.id}>
                Delete
              </Danger>
            </Actions>
          </Row>
        ))}

      <ConfirmDialog
        open={marked !== null}
        title="Delete this post?"
        description={
          marked
            ? `"${marked.content.slice(0, 80)}${marked.content.length > 80 ? '…' : ''}" by @${marked.username} will be gone for good. Hiding it instead keeps it restorable.`
            : ''
        }
        confirmLabel="Yes, delete it"
        onConfirm={confirmDeletion}
        onCancel={() => setMarked(null)}
      />
    </section>
  );
}
