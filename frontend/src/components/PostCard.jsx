// =====================================================================================
// frontend/src/components/PostCard.jsx
// -------------------------------------------------------------------------------------
// One post on the timeline. The content is rendered as a plain text child - never with
// dangerouslySetInnerHTML - so a post that contains markup stays harmless text.
// Edit and delete buttons only appear on the reader's own posts (the server enforces
// the same rule independently). A post a moderator hid is still shown to its own
// author, with a clear "Hidden by a moderator" badge, so the author is never left
// wondering what happened to it.
// =====================================================================================

import { Link } from 'react-router-dom';
import styled from '@emotion/styled';

const Card = styled.article`
  background: var(--meow-surface);
  border: 2px solid var(--meow-line);
  border-left: 6px solid var(--meow-accent);
  border-radius: var(--meow-radius);
  padding: 14px 16px;
  margin: 0 0 12px;
`;

const Head = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 8px;
`;

const Author = styled(Link)`
  font-weight: 700;
  color: var(--meow-primary);
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
`;

const When = styled(Link)`
  font-size: 0.85rem;
  color: var(--meow-muted);
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
`;

const Body = styled.p`
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
`;

const Actions = styled.div`
  display: flex;
  gap: 8px;
  margin-top: 10px;
`;

const HiddenBadge = styled.p`
  margin: 0 0 8px;
  display: inline-block;
  border: 2px solid var(--meow-error);
  color: var(--meow-error);
  border-radius: 8px;
  padding: 2px 10px;
  font-size: 0.85rem;
  font-weight: 700;
`;

const actionBase = `
  border-radius: 8px;
  border: 2px solid var(--meow-primary);
  background: var(--meow-primary);
  color: #fff8e7;
  padding: 6px 12px;
  cursor: pointer;
  font: inherit;
  text-decoration: none;
  display: inline-block;
`;

const EditLink = styled(Link)`
  ${actionBase}
`;

const DeleteButton = styled.button`
  ${actionBase}
  background: var(--meow-surface);
  color: var(--meow-error);
  border-color: var(--meow-error);

  &:hover {
    background: #fdeaea;
  }
`;

/** The API sends "YYYY-MM-DD HH:MM:SS"; make it readable without a date library. */
export function formatDateTime(value) {
  const date = new Date(value.replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export default function PostCard({ post, user, onDelete }) {
  const isOwn = Boolean(user && user.username === post.username);
  const wasEdited = post.updatedAt && post.updatedAt !== post.createdAt;
  const isHidden = post.status === 'hidden';

  return (
    <Card
      aria-label={`Post by ${post.username}`}
      css={isHidden ? { borderLeftColor: 'var(--meow-error)' } : undefined}
    >
      <Head>
        <span>
          <Author to={`/u/${encodeURIComponent(post.username)}`}>@{post.username}</Author>
          {isOwn && <span className="visually-hidden"> (your post)</span>}
        </span>
        <When to={`/p/${post.id}`}>
          <time dateTime={post.createdAt.replace(' ', 'T')}>{formatDateTime(post.createdAt)}</time>
          {wasEdited ? ' · edited' : ''}
        </When>
      </Head>

      {isHidden && <HiddenBadge role="status">Hidden by a moderator</HiddenBadge>}

      <Body>{post.content}</Body>

      {isOwn && (
        <Actions>
          <EditLink to={`/p/${post.id}/edit`} aria-label={`Edit the post from ${post.username}`}>
            Edit
          </EditLink>
          <DeleteButton type="button" onClick={() => onDelete(post)} aria-label={`Delete the post from ${post.username}`}>
            Delete
          </DeleteButton>
        </Actions>
      )}
    </Card>
  );
}
