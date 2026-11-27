// =====================================================================================
// frontend/src/pages/FollowListPage.jsx  (routes "/u/:username/followers|following")
// -------------------------------------------------------------------------------------
// The public follow graph lists. Public on purpose (a microblog's follower list is
// not a secret) - the private surface of this feature is the notifications inbox,
// which lives behind its own authorisation on the server. The direction comes from
// a prop chosen by the route, and the API answers the matching list; each row links
// onward to a profile, so the graph is walkable by tapping through,
// so the graph is walkable by tapping through.
// =====================================================================================

import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import StatusMessage from '../components/StatusMessage.jsx';
import { getFollowGraph } from '../api.js';

export default function FollowListPage({ direction }) {
  // 'followers' | 'following' - which list this route instance renders.
  const { username } = useParams();
  const [names, setNames] = useState(null); // null = loading
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let pageStillOpen = true;
    setNames(null);
    setError('');
    getFollowGraph(username, direction)
      .then((list) => {
        if (pageStillOpen) setNames(list);
      })
      .catch((problem) => {
        if (pageStillOpen) {
          setError(
            problem.status === 404
              ? `There is no MeowLog account called "${username}".`
              : problem.message,
          );
        }
      });
    return () => {
      pageStillOpen = false;
    };
  }, [username, direction, attempt]);

  const heading = direction === 'followers' ? 'Followers' : 'Following';
  const empty =
    direction === 'followers'
      ? `@${username} has no followers yet.`
      : `@${username} does not follow anybody yet.`;

  return (
    <section>
      <h1>
        @{username} · {heading}
      </h1>
      <p>
        <Link to={`/u/${encodeURIComponent(username)}`}>Back to the profile</Link>
      </p>

      {error && (
        <>
          <StatusMessage variant="error">{error}</StatusMessage>
          {!error.startsWith('There is no MeowLog account') && (
            <button type="button" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
          )}
        </>
      )}

      {!error && names === null && <StatusMessage variant="loading">Loading this list…</StatusMessage>}

      {!error && names !== null && names.length === 0 && (
        <StatusMessage variant="empty">{empty}</StatusMessage>
      )}

      {!error && names !== null && names.length > 0 && (
        <ul>
          {names.map((name) => (
            <li key={name}>
              <Link to={`/u/${encodeURIComponent(name)}`}>@{name}</Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
