// src/__tests__/Composer.test.jsx - the composer's draft autosave. Review
// 2026-12-01, task 8: the storage key carries the signed-in user's id, so two
// accounts on one computer never reopen (or overwrite) each other's unsent text.
// api.js is mocked: the two renders must touch two different localStorage keys.

import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Composer from '../components/Composer.jsx';

vi.mock('../api.js', () => ({ createPost: vi.fn(), runAssist: vi.fn() }));

beforeEach(() => localStorage.clear());

function type(text) {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
}

describe('Composer draft slots are per user', () => {
  it('two different user ids store under two different keys', () => {
    const first = render(<Composer onCreated={() => {}} draftOwnerId={7} />);
    type('alex unsent text');
    expect(localStorage.getItem('meowlog-draft-timeline-7')).toBe('alex unsent text');
    first.unmount();

    render(<Composer onCreated={() => {}} draftOwnerId={9} />);
    // The second account starts from an empty box: it must not reopen key 7...
    expect(screen.getByRole('textbox')).toHaveValue('');
    type('mia unsent text');
    expect(localStorage.getItem('meowlog-draft-timeline-9')).toBe('mia unsent text');
    // ...and writing here never touches the other account's draft.
    expect(localStorage.getItem('meowlog-draft-timeline-7')).toBe('alex unsent text');
  });
});
