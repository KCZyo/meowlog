// =====================================================================================
// frontend/src/components/MentionText.jsx
// -------------------------------------------------------------------------------------
// Post text rendered so @usernames become profile links - while staying as React
// CHILDREN only. The text is split into plain strings and Link elements; nothing is
// ever injected as HTML, so the XSS discipline of PostCard is untouched: a post that
// contains markup is still harmless text, and an @token that is not a valid username
// stays ordinary text (the server only ever notifies valid accounts, but the link is
// only drawn for the same shape so clicking one can never 404 on a typo-shaped token).
// =====================================================================================

import { Link } from 'react-router-dom';

/** The same token rule the server uses: the username rule itself
 *  ([A-Za-z0-9_]{3,30}, which may start with a digit or underscore), only after
 *  whitespace/punctuation/start - never glued onto the end of another word. */
const MENTION_TOKEN = /(?<![\p{L}\p{N}])@([A-Za-z0-9_]{3,30})(?![A-Za-z0-9_])/gu;

export default function MentionText({ text }) {
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(MENTION_TOKEN)) {
    if (match.index > last) {
      parts.push(text.slice(last, match.index));
    }
    parts.push(
      <Link key={`${match[1]}-${match.index}`} to={`/u/${encodeURIComponent(match[1])}`}>
        @{match[1]}
      </Link>,
    );
    last = match.index + match[0].length;
  }
  if (last < text.length) {
    parts.push(text.slice(last));
  }
  return <>{parts}</>;
}
