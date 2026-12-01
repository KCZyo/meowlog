// =====================================================================================
// frontend/src/pages/TimelinePage.jsx  (routes "/" and "/timeline")
// -------------------------------------------------------------------------------------
// Composer on top, a search box, then posts newest first, five at a time. "Older
// posts" asks the API for the next cursor page and appends it; searching replaces
// the list with matches and hides pagination (the server caps a search answer).
// Loading, empty and error each have their own sentence, and the error copy offers
// a way to try again.
// =====================================================================================

import { useEffect, useState } from 'react';
import styled from '@emotion/styled';
import { Link } from 'react-router-dom';
import Composer from '../components/Composer.jsx';
import PostList from '../components/PostList.jsx';
import StatusMessage from '../components/StatusMessage.jsx';
import { getPosts, runAssist } from '../api.js';
import TrendingRow from '../components/TrendingRow.jsx';

// Search row: same surface + line language as the post cards, full column width.
const SearchRow = styled.form`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0 0 var(--meow-gap);

  label {
    font-weight: 600;
    color: var(--meow-muted);
  }

  input[type='search'] {
    flex: 1;
    min-width: 180px;
    padding: 9px 12px;
    border: 2px solid var(--meow-line);
    border-radius: var(--meow-radius);
    background: var(--meow-surface);
    color: var(--meow-text);
    font: inherit;

    &:focus {
      outline: 2px solid var(--meow-accent);
      outline-offset: 1px;
    }
  }

  button {
    padding: 8px 12px;
    border: 2px solid var(--meow-line);
    border-radius: var(--meow-radius);
    background: var(--meow-surface);
    color: var(--meow-text);
    font: inherit;
    cursor: pointer;

    &:hover { border-color: var(--meow-accent); }
  }
`;

// MeowAssist strip: same surface language as the search row; the answer is plain
// text in the page flow (screen readers get it, nothing is injected as HTML).
const SummaryRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin: 0 0 var(--meow-gap);

  button {
    padding: 8px 12px;
    border: 2px solid var(--meow-line);
    border-radius: var(--meow-radius);
    background: var(--meow-surface);
    color: var(--meow-text);
    font: inherit;
    cursor: pointer;

    &:hover { border-color: var(--meow-accent); }
    &:disabled { opacity: 0.6; cursor: default; }
  }

  span {
    color: var(--meow-muted);
    font-style: italic;
  }
`;

const MoreButton = styled.button`
  display: block;
  width: 100%;
  margin-top: var(--meow-gap);
  padding: 10px;
  border: 2px solid var(--meow-accent);
  border-radius: var(--meow-radius);
  background: var(--meow-surface);
  color: var(--meow-text);
  font: inherit;
  font-weight: 600;
  cursor: pointer;

  &:hover { background: var(--meow-accent); }
  &:disabled { opacity: 0.6; cursor: default; }
`;

// Placeholder card matching the real card's box language (surface, 2px line,
// same radius/spacing) so the swap to real posts does not move the page.
const SkeletonGroup = styled.div`
  .skeleton-line {
    height: 12px;
    margin: 10px 0;
    border-radius: 6px;
    background: linear-gradient(
      100deg,
      var(--meow-skeleton) 40%,
      var(--meow-skeleton-hi) 50%,
      var(--meow-skeleton) 60%
    );
    background-size: 200% 100%;
    animation: meow-shimmer 1.4s linear infinite;
  }
`;

const SkeletonCard = styled.div`
  background: var(--meow-surface);
  border: 2px solid var(--meow-line);
  border-left: 6px solid var(--meow-skeleton);
  border-radius: var(--meow-radius);
  padding: 14px 16px;
  margin: 0 0 12px;
`;

const ScopeRow = styled.div`
  display: flex;
  gap: 8px;
  margin: 0 0 var(--meow-gap);
`;

const ScopeTab = styled.button`
  padding: 7px 16px;
  border-radius: 999px;
  border: 2px solid var(--meow-line);
  background: ${(props) => (props.$active ? 'var(--meow-accent)' : 'var(--meow-surface)')};
  color: ${(props) => (props.$active ? 'var(--meow-on-accent)' : 'var(--meow-text)')};
  font: inherit;
  font-weight: 600;
  cursor: pointer;

  &:hover { border-color: var(--meow-accent); }
`;

export default function TimelinePage({ user, assistAvailable = false }) {
  // null means "not loaded yet", an array means "loaded", and an error string means the
  // last attempt failed.
  const [posts, setPosts] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  // Search: what is typed and what was actually sent (only on submit, so typing
  // does not fire a request per keystroke).
  // MeowAssist summary strip: rendered as plain text under the search row.
  const [summary, setSummary] = useState({ state: 'idle', text: '' });
  const [typedQuery, setTypedQuery] = useState('');
  const [query, setQuery] = useState('');

  // Timeline scope: 'all' is the public feed, 'following' the personal one
  // (signed-in only - the tab only renders when there is a session).
  const [scope, setScope] = useState('all');

  // Cursor pagination: hasOlder comes from the API; loadingMore guards the button.
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let pageStillOpen = true;
    setPosts(null);
    setError('');
    setHasOlder(false);
    getPosts(query ? { q: query } : scope === 'following' ? { scope: 'following' } : {})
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
  }, [attempt, query, scope]);

  function postCreated(post) {
    setPosts((current) => [post, ...(current ?? [])]);
  }

  function appendOlderPage() {
    if (loadingMore || !hasOlder || posts === null || posts.length === 0) {
      return;
    }
    setLoadingMore(true);
    setError('');
    const oldest = posts[posts.length - 1];
    getPosts({ before: oldest.createdAt, beforeId: oldest.id, ...(scope === 'following' ? { scope: 'following' } : {}) })
      .then((page) => {
        setPosts((current) => [...(current ?? []), ...page.posts]);
        setHasOlder(page.hasOlder);
      })
      .catch((problem) => setError(problem.message))
      .finally(() => setLoadingMore(false));
  }

  // MeowAssist "summarise": the server picks the newest 20 visible posts itself;
  // the client only asks. 503/429 answers come back as friendly sentences.
  async function handleSummarise() {
    setSummary({ state: 'busy', text: '' });
    try {
      const result = await runAssist('summarise');
      setSummary({ state: 'done', text: result.text });
    } catch (problem) {
      setSummary({ state: 'failed', text: problem.message });
    }
  }

  return (
    <section>
      <h1>Timeline</h1>
      <p>Everyone shares one timeline. A post is at most 280 characters, emoji included.</p>

      {user && (
        <ScopeRow role="group" aria-label="Which timeline to read">
          <ScopeTab type="button" $active={scope === 'all'} aria-pressed={scope === 'all'} onClick={() => setScope('all')}>
            All
          </ScopeTab>
          <ScopeTab
            type="button"
            $active={scope === 'following'}
            aria-pressed={scope === 'following'}
            onClick={() => setScope('following')}
          >
            Following
          </ScopeTab>
        </ScopeRow>
      )}

      <TrendingRow />

      {user ? (
        <Composer onCreated={postCreated} assistAvailable={assistAvailable} draftOwnerId={user.id} />
      ) : (
        <StatusMessage variant="info">
          <Link to="/signin">Sign in</Link> or <Link to="/register">create an account</Link> to add your own post.
        </StatusMessage>
      )}

      <SearchRow
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(typedQuery.trim());
        }}
      >
        <label htmlFor="timeline-search">Search posts</label>
        <input
          id="timeline-search"
          type="search"
          value={typedQuery}
          onChange={(event) => setTypedQuery(event.target.value)}
          placeholder="e.g. deadline"
          maxLength={60}
        />
        {query !== '' && (
          <button type="button" onClick={() => { setTypedQuery(''); setQuery(''); }}>
            Clear search
          </button>
        )}
      </SearchRow>

      {user && assistAvailable && (
        <SummaryRow>
          <button type="button" onClick={handleSummarise} disabled={summary.state === 'busy'}>
            {summary.state === 'busy' ? 'Summarising…' : 'Summarise the timeline'}
          </button>
          {summary.state === 'done' && <span role="status">{summary.text}</span>}
          {summary.state === 'failed' && <span role="status">{summary.text}</span>}
        </SummaryRow>
      )}

      {error && (
        <>
          <StatusMessage variant="error">{error}</StatusMessage>
          <button type="button" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </>
      )}

      {!error && posts === null && (
        <>
          <StatusMessage variant="loading">{query ? 'Searching…' : 'Loading posts…'}</StatusMessage>
          {/* Skeleton cards: the list keeps its shape while loading, so posts
              do not jump the layout when they arrive. aria-hidden - the
              sentence above is what assistive technology hears. */}
          <SkeletonGroup aria-hidden="true">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </SkeletonGroup>
        </>
      )}

      {!error && posts !== null && posts.length === 0 && (
        <StatusMessage variant="empty">
          {query
            ? <>Nothing on the timeline matches “{query}”.</>
            : scope === 'following'
              ? 'Your Following timeline is empty. Follow accounts from their profile page and their posts land here.'
              : 'No posts on the timeline yet. Be the first one.'}
        </StatusMessage>
      )}

      {!error && posts !== null && posts.length > 0 && (
        <>
          <PostList
            posts={posts}
            user={user}
            onDeleted={(removed) => setPosts((current) => (current ?? []).filter((p) => p.id !== removed.id))}
          />

          {/* Pagination belongs to the plain timeline only: a search answer is one
              bounded page and is labelled as such. */}
          {query === '' && hasOlder && (
            <MoreButton type="button" onClick={appendOlderPage} disabled={loadingMore}>
              {loadingMore ? 'Loading…' : 'Older posts'}
            </MoreButton>
          )}
          {query === '' && !hasOlder && posts.length > 5 && (
            <StatusMessage variant="info">That is the beginning of the timeline.</StatusMessage>
          )}
        </>
      )}
    </section>
  );
}
