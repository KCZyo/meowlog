// src/__tests__/PostCard.test.jsx - the timeline card: ownership-only edit/delete,
// the hidden badge, tag chips, and the optimistic like (flip instantly, confirm from
// the server's answer, roll back on failure). Issue #16.

import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import PostCard, { formatDateTime, formatRelative } from '../components/PostCard.jsx';
import * as api from '../api.js';

vi.mock('../api.js', () => ({
  likePost: vi.fn(),
  unlikePost: vi.fn(),
}));

beforeEach(() => {
  api.likePost.mockReset();
  api.unlikePost.mockReset();
});

const author = { username: 'mia' };
const reader = { username: 'toki' };

function post(overrides) {
  return {
    id: 7,
    username: 'mia',
    content: 'Mochi knocked the treat jar over again \u{1F63F}',
    createdAt: '2026-03-14 09:30:00',
    updatedAt: null,
    status: 'public',
    likes: 2,
    likedByMe: false,
    commentCount: 3,
    tags: ['cats'],
    ...overrides,
  };
}

function renderCard(p, user, onDelete = () => {}) {
  return render(
    <MemoryRouter>
      <PostCard post={p} user={user} onDelete={onDelete} />
    </MemoryRouter>
  );
}

describe('formatDateTime', () => {
  it('turns the API timestamp into a readable date', () => {
    expect(formatDateTime('2026-03-14 12:00:00')).toMatch(/14 Mar/); // mid-day UTC: same calendar day for every realistic runner TZ
  });

  it('returns the original text if the value cannot be a date', () => {
    expect(formatDateTime('not a date')).toBe('not a date');
  });
});

describe('formatRelative', () => {
  it('uses a relative label for recent posts', () => {
    const now = new Date('2026-11-27T12:00:00Z'); // UTC - the API timestamps are UTC
    expect(formatRelative('2026-11-27 11:55:00', now)).toBe('5m');
    expect(formatRelative('2026-11-27 09:00:00', now)).toBe('3h');
    expect(formatRelative('2026-11-27 11:59:30', now)).toBe('just now');
  });

  it('falls back to the absolute date past a day', () => {
    const now = new Date('2026-11-27T12:00:00Z'); // UTC - the API timestamps are UTC
    expect(formatRelative('2026-03-14 12:00:00', now)).toMatch(/14 Mar/);
  });

  it('returns the original text if the value cannot be a date', () => {
    expect(formatRelative('not a date')).toBe('not a date');
  });
});

describe('PostCard visibility', () => {
  it('puts an initials avatar in the author line', () => {
    const { container } = renderCard(post({}));
    const discs = container.querySelectorAll('[aria-hidden="true"]');
    const letter = [...discs].find((el) => el.textContent === 'm');
    expect(letter).toBeTruthy();
  });
  it('offers edit and delete only on the author\u2019s own card', () => {
    renderCard(post({}), author);
    expect(screen.getByRole('link', { name: /Edit the post from mia/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete the post from mia/ })).toBeInTheDocument();
  });

  it('hides edit and delete from a reader who is not the author', () => {
    renderCard(post({}), reader);
    expect(screen.queryByRole('button', { name: /Delete the post from mia/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Edit the post from mia/ })).not.toBeInTheDocument();
  });

  it('shows the hidden badge only for posts a moderator hid', () => {
    renderCard(post({ status: 'hidden' }), author);
    const badge = screen.getByText('Hidden by a moderator');
    expect(badge).toHaveAttribute('role', 'status');
  });

  it('links each tag chip to its tag page', () => {
    renderCard(post({ tags: ['cats', 'chaos'] }), reader);
    const row = screen.getByRole('navigation', { name: 'Hashtags on this post' });
    expect(row).toHaveTextContent('#cats');
    expect(row).toHaveTextContent('#chaos');
  });

  it('writes the machine-readable datetime as UTC', () => {
    const { container } = renderCard(post({}), reader);
    const time = container.querySelector('time');
    expect(time).toHaveAttribute('dateTime', '2026-03-14T09:30:00Z');
  });

  it('marks a post that was edited', () => {
    renderCard(post({ updatedAt: '2026-03-14 10:00:00' }), reader);
    expect(screen.getByText(/edited/)).toBeInTheDocument();
  });

  it('passes delete clicks up to the parent with the post', () => {
    const onDelete = vi.fn();
    renderCard(post({}), author, onDelete);
    fireEvent.click(screen.getByRole('button', { name: /Delete the post from mia/ }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onDelete.mock.calls[0][0].id).toBe(7);
  });
});

describe('PostCard optimistic like', () => {
  it('flips the button before the server answers, then keeps the server\u2019s count', async () => {
    let resolveLike;
    api.likePost.mockReturnValue(new Promise((r) => { resolveLike = r; }));

    renderCard(post({ likes: 2 }), author);
    const button = screen.getByRole('button', { name: /Like the post from mia/ });

    fireEvent.click(button);
    // The UI moved first: liked, count up by one, without waiting for the answer.
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(button).toHaveTextContent('\u{1F49B} Liked \u00B7 3');

    // The server answers with the authoritative count (it may differ from ours).
    resolveLike({ likes: 5, likedByMe: true });
    await screen.findByText('\u{1F49B} Liked \u00B7 5');
    expect(api.likePost).toHaveBeenCalledWith(7);
  });

  it('rolls back when the request fails and shows the error sentence', async () => {
    api.unlikePost.mockRejectedValue(new Error('The server could not be reached, so the request did not happen.'));

    renderCard(post({ likes: 4, likedByMe: true }), author);
    const button = screen.getByRole('button', { name: /Unlike the post from mia/ });

    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'false');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('could not be reached');
    // The values the user had before the click are back.
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(button).toHaveTextContent('\u{1F49B} Liked \u00B7 4');
  });

  it('locks the button while a like is in flight so double clicks cannot race', () => {
    let resolveLike;
    api.likePost.mockReturnValue(new Promise((r) => { resolveLike = r; }));

    renderCard(post({ likes: 0 }), author);
    const button = screen.getByRole('button', { name: /Like the post from mia/ });

    fireEvent.click(button);
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(api.likePost).toHaveBeenCalledTimes(1);
    resolveLike({ likes: 1, likedByMe: true });
  });

  it('signed-out readers see the count but no like button', () => {
    renderCard(post({ likes: 9 }), null);
    expect(screen.getByLabelText('9 likes')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /the post from mia/ })).not.toBeInTheDocument();
  });
});
