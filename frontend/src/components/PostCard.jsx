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

import { useState } from 'react';
import { Link } from 'react-router-dom';
import styled from '@emotion/styled';
import { likePost, unlikePost } from '../api.js';
import Avatar from './Avatar.jsx';
import MentionText from './MentionText.jsx';

const Card = styled.article`
  background: var(--meow-surface);
  border: 2px solid var(--meow-line);
  border-left: 6px solid var(--meow-accent);
  border-radius: var(--meow-radius);
  padding: 14px 16px;
  margin: 0 0 12px;
  transition: box-shadow 0.18s ease, transform 0.18s ease,
    background-color 0.2s ease, border-color 0.2s ease;
  /* Entrance: the card fades and slides up when it mounts (new post, or the
     next page of older posts). PostList staggers the delay a few cards at a
     time so a fresh timeline unrolls top-to-bottom. Reduced-motion users
     skip all of it via the global rule in global.css. */
  animation: meow-card-in 0.3s cubic-bezier(0.22, 1, 0.36, 1) backwards;

  /* A clear lift on hover - enough to read on screen, small enough to stay
     tasteful; the global reduced-motion rule flattens it for users who opt out. */
  &:hover {
    box-shadow: 0 8px 22px var(--meow-shadow);
    transform: translateY(-3px);
  }
`;

// Avatar + handle sit side by side at the top of the card, the way every
// microblog lays out an author line.
const AuthorLine = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 10px;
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

// Tag chips: the server hands each post its tags (derived from its text), and each
// chip links to that tag's page. They are links, not buttons - reading a tag page is
// public, exactly like reading the timeline.
const TagRow = styled.nav`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
`;

const TagLink = styled(Link)`
  border: 2px solid var(--meow-line);
  border-radius: 999px;
  background: var(--meow-hover);
  color: var(--meow-primary);
  padding: 3px 12px;
  font-size: 0.85rem;
  font-weight: 700;
  text-decoration: none;

  &:hover {
    border-color: var(--meow-accent);
    background: var(--meow-accent);
    color: var(--meow-on-accent);
    text-decoration: none;
  }

  transition: transform 0.14s ease, background-color 0.14s ease,
    color 0.14s ease, border-color 0.14s ease;

  &:active { transform: scale(0.93); }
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
  color: var(--meow-on-primary);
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
    background: var(--meow-danger-soft);
  }
`;

// The like button lives on every card, not only the author's: it is the one write
// everybody signed-in can make on anyone's post. likedByMe decides the fill.
const LikeButton = styled.button`
  ${actionBase}
  background: ${(props) => (props.$liked ? 'var(--meow-accent)' : 'var(--meow-surface)')};
  color: ${(props) => (props.$liked ? 'var(--meow-on-accent)' : 'var(--meow-primary)')};
  border-color: var(--meow-accent);
  font-variant-numeric: tabular-nums;

  /* Optimistic feedback made visible: the button pops the instant the reader
     presses it - and only then, never when an already-liked card just loads.
     The slight overshoot easing reads as a bounce, not a flash. Reduced-motion
     users get the flattened animation from global.css. */
  ${(props) => (props.$pop ? 'animation: meow-pop 0.25s cubic-bezier(0.34, 1.56, 0.64, 1);' : '')}

  &:hover {
    background: var(--meow-accent);
    color: var(--meow-on-accent);
  }
`;

// The thread itself lives on the post page; the card only links to it and shows
// how many replies there are, so comments stay discoverable from the timeline.
// It is a plain link - reading comments is public, no sign-in needed.
const CommentLink = styled(Link)`
  ${actionBase}
  background: var(--meow-surface);
  color: var(--meow-primary);
  border-color: var(--meow-primary);
  font-variant-numeric: tabular-nums;

  &:hover {
    background: var(--meow-hover);
  }
`;


// The API answers with naive MySQL datetimes and the server clock runs on UTC,
// so "2026-12-15 09:01:00" has to be parsed as UTC. Parsing it as browser-local
// time made cards read hours off for every non-UTC viewer (an HK viewer saw
// "8h" on a post made a minute earlier). Values that already carry a zone
// offset pass through untouched; text that is not a date still returns as-is.
function parseServerTime(value) {
  const iso = value.includes('T') ? value : value.replace(' ', 'T');
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/.test(iso);
  return new Date(hasZone ? iso : `${iso}Z`);
}

/** The API sends "YYYY-MM-DD HH:MM:SS"; make it readable without a date library. */
/**
 * Relative label for a fresh-feeling timeline (a 2026 pattern: "5m", "3h"),
 * falling back to the absolute date past a day so old posts stay precise.
 * formatDateTime is kept as the absolute form - it is what the tooltip shows
 * and what the component tests pin down.
 */
export function formatRelative(value, now = new Date()) {
  const date = parseServerTime(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return formatDateTime(value);
}

export function formatDateTime(value) {
  const date = parseServerTime(value);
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

export default function PostCard({ post, user, onDelete, removing = false }) {
  const isOwn = Boolean(user && user.username === post.username);
  const wasEdited = post.updatedAt && post.updatedAt !== post.createdAt;
  const isHidden = post.status === 'hidden';

  // Local mirror of the server's like state: the API answer carries the fresh
  // count, so the card never has to reload to stay honest.
  const [likes, setLikes] = useState(post.likes ?? 0);
  const [liked, setLiked] = useState(Boolean(post.likedByMe));
  const [likeBusy, setLikeBusy] = useState(false);
  const [likeError, setLikeError] = useState('');
  // The pop plays for the press, not for the state: a card that loads already
  // liked stays still. The animation resets itself on animationend.
  const [pop, setPop] = useState(false);

  // Optimistic UI: the button flips the instant it is pressed instead of waiting
  // for the round trip. The server's answer then confirms (it always carries the
  // true count); if the request fails outright, the previous values are restored
  // and the error is shown. A pending request still locks the button so a double
  // click cannot race two updates.
  async function toggleLike() {
    if (likeBusy) return;
    const wasLiked = liked;
    const wasCount = likes;
    setLikeBusy(true);
    setLikeError('');
    if (!wasLiked) setPop(true);
    setLiked(!wasLiked);
    setLikes(wasCount + (wasLiked ? -1 : 1));
    try {
      const answer = wasLiked ? await unlikePost(post.id) : await likePost(post.id);
      setLikes(answer.likes);
      setLiked(answer.likedByMe);
    } catch (problem) {
      setLiked(wasLiked);
      setLikes(wasCount);
      setLikeError(problem.message);
    } finally {
      setLikeBusy(false);
    }
  }

  return (
    <Card
      aria-label={`Post by ${post.username}`}
      css={[
        isHidden && { borderLeftColor: 'var(--meow-error)' },
        // The parent asked for this card to leave: fade first, unmount after.
        removing && { animation: 'meow-fade-out 0.24s ease forwards', pointerEvents: 'none' },
      ]}
    >
      <Head>
        <AuthorLine>
          <Avatar username={post.username} />
          <span>
            <Author to={`/u/${encodeURIComponent(post.username)}`}>@{post.username}</Author>
            {isOwn && <span className="visually-hidden"> (your post)</span>}
          </span>
        </AuthorLine>
        <When to={`/p/${post.id}`} title={formatDateTime(post.createdAt)}>
          <time dateTime={post.createdAt.replace(' ', 'T') + 'Z'}>{formatRelative(post.createdAt)}</time>
          {wasEdited ? ' · edited' : ''}
        </When>
      </Head>

      {isHidden && <HiddenBadge role="status">Hidden by a moderator</HiddenBadge>}

      <Body><MentionText text={post.content} /></Body>

      {(post.tags ?? []).length > 0 && (
        <TagRow aria-label="Hashtags on this post">
          {post.tags.map((tag) => (
            <TagLink key={tag} to={`/tag/${encodeURIComponent(tag)}`}>
              #{tag}
            </TagLink>
          ))}
        </TagRow>
      )}

      {likeError && (
        <p role="alert" style={{ color: 'var(--meow-error)', margin: '8px 0 0' }}>{likeError}</p>
      )}

      <Actions>
        <CommentLink to={`/p/${post.id}`} aria-label={`Comments on the post from ${post.username}`}>
          💬 {post.commentCount ?? 0}
        </CommentLink>
        {user ? (
          <LikeButton
            type="button"
            $liked={liked}
            $pop={pop}
            onAnimationEnd={() => setPop(false)}
            onClick={toggleLike}
            disabled={likeBusy}
            aria-pressed={liked}
            aria-label={liked ? `Unlike the post from ${post.username}` : `Like the post from ${post.username}`}
          >
            {liked ? '💛 Liked' : '🤍 Like'} · {likes}
          </LikeButton>
        ) : (
          likes > 0 && <span aria-label={`${likes} likes`}>💛 {likes}</span>
        )}
      </Actions>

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
