// =====================================================================================
// frontend/src/pages/NotificationsPage.jsx  (route "/notifications")
// -------------------------------------------------------------------------------------
// The signed-in bell inbox: who mentioned, liked, replied to or followed you, newest
// first. Opening the page IS the read-mark - the server flips is_read while it
// answers, and onDelivered() clears the nav dot here, so the count in the bar can
// never disagree with what was just shown. An anonymous visitor is bounced to sign
// in (the API refuses the inbox with 401 anyway; the bounce is the honest UI for it).
// =====================================================================================

import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import styled from '@emotion/styled';
import StatusMessage from '../components/StatusMessage.jsx';
import { getNotifications } from '../api.js';
import { formatDateTime } from '../components/PostCard.jsx';

const Row = styled.li`
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  align-items: baseline;
  background: var(--meow-surface);
  border: 2px solid var(--meow-line);
  border-left: 6px solid var(--meow-accent);
  border-radius: var(--meow-radius);
  padding: 10px 14px;
  margin: 0 0 8px;
  list-style: none;
`;

const When = styled.span`
  margin-left: auto;
  font-size: 0.85rem;
  color: var(--meow-muted);
`;

// Plain objects, not builder functions: the row renders {who} {sentence.text},
// so the actor handle already sits beside the sentence and nothing consumes an
// actor argument. (A function-valued map would render sentence.text as
// undefined - the bug fixed on 2026-12-15 after the S4 recapture exposed rows
// reading "@mia view the post" with no like/comment sentence.)
const SENTENCE = {
  mention: { text: `mentioned you in a post`, emoji: '📣' },
  like: { text: `liked your post`, emoji: '💛' },
  comment: { text: `commented on your post`, emoji: '💬' },
  follow: { text: `started following you`, emoji: '🐾' },
};

export default function NotificationsPage({ user, sessionLoaded, onDelivered }) {
  const [items, setItems] = useState(null); // null = loading
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!user) {
      return undefined;
    }
    let pageStillOpen = true;
    setItems(null);
    setError('');
    getNotifications()
      .then((list) => {
        if (pageStillOpen) {
          setItems(list);
          onDelivered(); // the server marked them read as it answered
        }
      })
      .catch((problem) => {
        if (pageStillOpen) setError(problem.message);
      });
    return () => {
      pageStillOpen = false;
    };
  }, [user, attempt, onDelivered]);

  if (!sessionLoaded) {
    return (
      <section>
        <h1>Notifications</h1>
        <StatusMessage variant="loading">Checking your session…</StatusMessage>
      </section>
    );
  }

  if (!user) {
    return <Navigate to="/signin" state={{ from: '/notifications' }} replace />;
  }

  return (
    <section>
      <h1>Notifications</h1>
      <p>
        Mentions, likes, replies and new followers. Opening this page marks them read -
        the bell in the bar only ever counts what you have not seen yet.
      </p>

      {error && (
        <>
          <StatusMessage variant="error">{error}</StatusMessage>
          <button type="button" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </>
      )}

      {!error && items === null && <StatusMessage variant="loading">Opening your bell…</StatusMessage>}

      {!error && items !== null && items.length === 0 && (
        <StatusMessage variant="empty">
          Nothing new. When somebody mentions, likes, replies to or follows you, it shows up here.
        </StatusMessage>
      )}

      {!error && items !== null && items.length > 0 && (
        <ul style={{ margin: 0, padding: 0 }}>
          {items.map((item) => {
            const sentence = SENTENCE[item.kind] ?? { text: `did something`, emoji: '🔔' };
            const who = item.actor ? (
              <Link to={`/u/${encodeURIComponent(item.actor)}`}>@{item.actor}</Link>
            ) : (
              'Someone'
            );
            return (
              <Row key={item.id}>
                <span aria-hidden="true">{sentence.emoji}</span>
                <span>
                  {who} {sentence.text}
                  {item.postId !== null && (
                    <>
                      {' '}
                      <Link to={`/p/${item.postId}`}>view the post</Link>
                    </>
                  )}
                </span>
                <When>{formatDateTime(item.createdAt)}</When>
              </Row>
            );
          })}
        </ul>
      )}
    </section>
  );
}
