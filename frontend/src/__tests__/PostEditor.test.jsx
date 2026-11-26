// src/__tests__/PostEditor.test.jsx - the shared editor: code-point counting (emoji
// counts as one, exactly like mb_strlen on the server), the over-280 block, draft
// autosave across remounts, and the MeowAssist shorten button keeping the draft safe
// on failure. Issue #16.

import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import PostEditor from '../components/PostEditor.jsx';

function editor(extra = {}) {
  return render(
    <PostEditor
      initialContent=""
      submitLabel="Post it"
      onSubmit={() => {}}
      {...extra}
    />
  );
}

function type(text) {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
}

describe('character counting', () => {
  it('counts emoji as one character, like the server does', () => {
    editor();
    type("Mochi \u{1F43E}"); // 5 + space + one emoji = 7 code points
    expect(screen.getByText(/7\/280/)).toBeInTheDocument();
  });

  it('blocks the submit button past 280 and says so', () => {
    editor();
    type('a'.repeat(281));
    expect(screen.getByRole('button', { name: 'Post it' })).toBeDisabled();
    expect(screen.getByText(/too long/)).toBeInTheDocument();
  });

  it('submits exactly 280 characters', () => {
    const onSubmit = vi.fn();
    editor({ onSubmit });
    type('a'.repeat(280));
    fireEvent.click(screen.getByRole('button', { name: 'Post it' }));
    expect(onSubmit).toHaveBeenCalledWith('a'.repeat(280));
  });

  it('an emoji of 4 UTF-16 units still fits inside the budget', () => {
    const onSubmit = vi.fn();
    editor({ onSubmit });
    type("\u{1F61D}".repeat(280));
    expect(screen.getByText(/280\/280/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Post it' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

describe('draft autosave (draftSlot)', () => {
  it('stores what is typed and restores it after a remount', () => {
    const first = editor({ draftSlot: 'timeline' });
    type('half-finished thought about Mochi');
    first.unmount();

    editor({ draftSlot: 'timeline' });
    expect(screen.getByRole('textbox')).toHaveValue('half-finished thought about Mochi');
  });

  it('clears the stored draft when the send goes through', () => {
    editor({ draftSlot: 'timeline', onSubmit: vi.fn() });
    type('off I go');
    fireEvent.click(screen.getByRole('button', { name: 'Post it' }));
    expect(localStorage.getItem('meowlog-draft-timeline')).toBeNull();
  });

  it('separate slots keep separate drafts', () => {
    editor({ draftSlot: 'edit' });
    type('editing post 3');
    expect(localStorage.getItem('meowlog-draft-edit')).toBe('editing post 3');

    const second = render(
      <PostEditor initialContent="post text from the server" submitLabel="Save" onSubmit={() => {}} />
    );
    // An editor with no slot at all starts from the post itself, never from storage.
    const boxes = screen.getAllByRole('textbox');
    expect(boxes[boxes.length - 1]).toHaveValue('post text from the server');
    second.unmount();
  });
});

describe('emoji shortcuts', () => {
  it('inserts the chosen emoji at the caret', () => {
    editor();
    const area = screen.getByRole('textbox');
    fireEvent.change(area, { target: { value: 'hi ' } });
    area.focus();
    area.setSelectionRange(3, 3); // caret behind the space
    fireEvent.click(screen.getByRole('button', { name: 'Insert the cat emoji' }));
    expect(area).toHaveValue("hi \u{1F431}");
  });
});

describe('MeowAssist shorten button', () => {
  it('replaces the draft only when the shorten succeeds', async () => {
    const onAssist = vi.fn().mockResolvedValue('short and sweet');
    editor({ onAssist });
    type('a very long draft that really should be shorter by now, honestly');
    fireEvent.click(screen.getByRole('button', { name: 'Shorten with MeowAssist' }));
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue('short and sweet'));
    expect(onAssist).toHaveBeenCalledTimes(1);
  });

  it('keeps the draft and shows a note when the shorten fails', async () => {
    const onAssist = vi.fn().mockRejectedValue(new Error('The help desk is resting - try again in a minute.'));
    editor({ onAssist });
    type('my precious draft');
    fireEvent.click(screen.getByRole('button', { name: 'Shorten with MeowAssist' }));
    const note = await screen.findByRole('status');
    expect(note).toHaveTextContent('help desk is resting');
    expect(screen.getByRole('textbox')).toHaveValue('my precious draft');
  });

  it('only appears when the parent wires onAssist', () => {
    editor();
    expect(screen.queryByRole('button', { name: 'Shorten with MeowAssist' })).not.toBeInTheDocument();
  });
});
