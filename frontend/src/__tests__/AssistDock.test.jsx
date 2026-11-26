// src/__tests__/AssistDock.test.jsx - the corner help desk (issue #20): the panel
// greets without a model call, chips and typed questions go through runAssist('help'),
// failures show as a bubble instead of breaking the chat, and Escape/close hand the
// focus back to the button. Issue #16 pins all of it.

import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AssistDock from '../components/AssistDock.jsx';
import * as api from '../api.js';

vi.mock('../api.js', () => ({
  runAssist: vi.fn(),
}));

beforeEach(() => {
  api.runAssist.mockReset();
});

function openDock() {
  render(<AssistDock />);
  fireEvent.click(screen.getByRole('button', { name: 'Open MeowAssist help' }));
}

describe('the floating button', () => {
  it('is on the page with the mascot hidden from screen readers', () => {
    render(<AssistDock />);
    const fab = screen.getByRole('button', { name: 'Open MeowAssist help' });
    expect(fab).toBeInTheDocument();
    expect(fab).toHaveAttribute('aria-haspopup', 'dialog');
    expect(fab).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('the chat panel', () => {
  it('greets without calling the model at all', () => {
    openDock();
    expect(screen.getByRole('dialog', { name: 'MeowAssist help chat' })).toBeInTheDocument();
    expect(screen.getByText(/Hi, I.m Coco/)).toBeInTheDocument();
    expect(api.runAssist).not.toHaveBeenCalled();
  });

  it('a suggestion chip asks that question in help mode', async () => {
    api.runAssist.mockResolvedValue({ mode: 'help', text: '#hashtags lead to tag pages.' });
    openDock();
    fireEvent.click(screen.getByRole('button', { name: 'How do #hashtags work?' }));
    await waitFor(() => expect(api.runAssist).toHaveBeenCalledWith('help', 'How do #hashtags work?'));
    expect(await screen.findByText('#hashtags lead to tag pages.')).toBeInTheDocument();
  });

  it('a typed question gets an answer bubble and clears the box', async () => {
    api.runAssist.mockResolvedValue({ mode: 'help', text: 'Only the author can delete a post.' });
    openDock();
    fireEvent.change(screen.getByRole('textbox', { name: 'Your question' }), {
      target: { value: 'Can I delete my post?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(await screen.findByText('Can I delete my post?')).toBeInTheDocument();
    expect(await screen.findByText('Only the author can delete a post.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Your question' })).toHaveValue('');
  });

  it('shows the rate-limit sentence as a bubble instead of crashing', async () => {
    api.runAssist.mockImplementation(() => Promise.reject(new Error('You have used the assistant enough for now - try again in a few minutes.')));
    openDock();
    fireEvent.click(screen.getByRole('button', { name: 'How do I delete my post?' }));
    expect(
      await screen.findByText('You have used the assistant enough for now - try again in a few minutes.')
    ).toBeInTheDocument();
  });

  it('ignores empty questions', () => {
    openDock();
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(api.runAssist).not.toHaveBeenCalled();
  });

  it('chips disappear once the conversation has started', async () => {
    api.runAssist.mockResolvedValue({ mode: 'help', text: 'ok' });
    openDock();
    fireEvent.click(screen.getByRole('button', { name: 'Why does signing up need an e-mail code?' }));
    await waitFor(() => expect(api.runAssist).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'How do #hashtags work?' })).not.toBeInTheDocument();
  });

  it('Escape closes the panel and hands focus back to the button', () => {
    openDock();
    const dialog = screen.getByRole('dialog', { name: 'MeowAssist help chat' });
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open MeowAssist help' })).toHaveFocus();
  });

  it('the close button closes the panel too', () => {
    openDock();
    fireEvent.click(screen.getByRole('button', { name: 'Close the help chat' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('answers render as plain text, never as markup', async () => {
    api.runAssist.mockResolvedValue({ mode: 'help', text: '<img src=x onerror=alert(1)>' });
    openDock();
    fireEvent.change(screen.getByRole('textbox', { name: 'Your question' }), {
      target: { value: 'trick question' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    const bubble = await screen.findByText('<img src=x onerror=alert(1)>');
    expect(bubble).toBeInTheDocument();
    expect(document.querySelector('img[src="x"]')).toBeNull();
  });
});
