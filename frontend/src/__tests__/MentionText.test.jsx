// src/__tests__/MentionText.test.jsx - the mention renderer: @tokens become profile
// links, everything else stays plain text, and nothing is ever HTML. Issue: social layer.

import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect } from 'vitest';
import MentionText from '../components/MentionText.jsx';

function renderText(text) {
  render(
    <MemoryRouter>
      <p>
        <MentionText text={text} />
      </p>
    </MemoryRouter>,
  );
}

describe('MentionText', () => {
  it('links an @username to its profile', () => {
    renderText('hello @mia how are you');
    const link = screen.getByRole('link', { name: '@mia' });
    expect(link).toHaveAttribute('href', '/u/mia');
  });

  it('leaves lookalikes alone: e-mails and mid-word @ stay text', () => {
    renderText('mail me at someone@example.com or use C@t');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('a too-short or too-long token is not a link', () => {
    renderText('@ab is short');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('links usernames that start with a digit or underscore, like the server allows', () => {
    renderText('hi @9lives and @_cat9');
    expect(screen.getByRole('link', { name: '@9lives' })).toHaveAttribute('href', '/u/9lives');
    expect(screen.getByRole('link', { name: '@_cat9' })).toHaveAttribute('href', '/u/_cat9');
  });

  it('a token longer than any username is no link at all - never a truncated one', () => {
    renderText('@supercalifragilisticexpialidocious'); // 34 letters, past the 30 cap
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('renders post text unchanged when there are no mentions', () => {
    renderText('plain post \u{1F63A}');
    expect(screen.getByText('plain post \u{1F63A}')).toBeInTheDocument();
  });

  it('a post that contains markup is still harmless text, not HTML', () => {
    renderText('<img src=x onerror=alert(1)> hi @mia');
    expect(screen.getByText(/<img src=x/)).toBeInTheDocument();
    // the mention after it still links
    expect(screen.getByRole('link', { name: '@mia' })).toBeInTheDocument();
  });
});
