// =====================================================================================
// frontend/src/components/TrendingRow.jsx
// -------------------------------------------------------------------------------------
// The five most-used hashtags of the last seven days, counted by the server over
// visible posts only. Public component: an anonymous visitor sees it too, because
// reading tags is public everywhere else as well. Each chip is a plain link to the
// tag page - one shared route, no new machinery. A failed or empty answer renders
// nothing at all: a quiet week is not an error page.
// =====================================================================================

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import styled from '@emotion/styled';
import { getTrending } from '../api.js';

const Row = styled.nav`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 0 0 var(--meow-gap);

  h2 {
    width: 100%;
    margin: 0;
    font-size: 0.9rem;
    color: var(--meow-muted);
  }
`;

// The rank numeral in front of each chip - chunky typography, the tag itself
// stays the accessible name (tests pin /^#cats/ style names, so the rank is
// aria-hidden decoration inside the link).
const Rank = styled.span`
  color: var(--meow-muted);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  margin-right: 4px;
`;

const Chip = styled(Link)`
  border: 2px solid var(--meow-line);
  border-radius: 999px;
  background: var(--meow-surface);
  color: var(--meow-primary);
  padding: 3px 12px;
  font-size: 0.85rem;
  font-weight: 700;
  text-decoration: none;

  small {
    color: var(--meow-muted);
    font-weight: 600;
  }

  &:hover {
    border-color: var(--meow-accent);
    background: var(--meow-accent);
    color: var(--meow-on-accent);
    transform: translateY(-2px);
  }

  transition: transform 0.14s ease, background-color 0.14s ease,
    color 0.14s ease, border-color 0.14s ease;

  &:active { transform: scale(0.93); }
`;

export default function TrendingRow() {
  const [tags, setTags] = useState(null); // null = loading, [] = genuinely quiet week

  useEffect(() => {
    let rowStillOpen = true;
    getTrending()
      .then((list) => {
        if (rowStillOpen) setTags(list);
      })
      .catch(() => {
        if (rowStillOpen) setTags([]); // a failed row is a quiet week, not an error page
      });
    return () => {
      rowStillOpen = false;
    };
  }, []);

  if (tags === null || tags.length === 0) {
    return null; // never render an empty heading
  }

  return (
    <Row aria-label="Trending tags this week">
      <h2>Trending this week</h2>
      {tags.map((entry, index) => (
        <Chip key={entry.tag} to={`/tag/${encodeURIComponent(entry.tag)}`}>
          <Rank aria-hidden="true">{index + 1}.</Rank>#{entry.tag} <small>· {entry.uses}</small>
        </Chip>
      ))}
    </Row>
  );
}
