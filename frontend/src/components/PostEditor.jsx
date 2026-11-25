// =====================================================================================
// frontend/src/components/PostEditor.jsx
// -------------------------------------------------------------------------------------
// The textarea plus emoji shortcuts plus the live counter. Used by the composer on the
// timeline (to create) and by /p/:id/edit (to save), so the counting rules live in one
// place. The counter counts code points - [...text].length - exactly like mb_strlen on
// the server, and a draft longer than 280 blocks the submit button.
// =====================================================================================

import { useId, useRef, useState } from 'react';
import styled from '@emotion/styled';
import EmojiBar from './EmojiBar.jsx';
import { MAX_POST_LENGTH, countCodePoints } from '../constants.js';

const Area = styled.textarea`
  width: 100%;
  min-height: 96px;
  padding: 10px 12px;
  border: 2px solid var(--meow-line);
  border-radius: var(--meow-radius);
  background: var(--meow-surface);
  resize: vertical;

  &:hover {
    border-color: var(--meow-accent);
  }
`;

const Row = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  margin-top: 8px;
`;

const Counter = styled.span`
  font-variant-numeric: tabular-nums;
  font-weight: 700;
  color: ${({ $over }) => ($over ? 'var(--meow-error)' : 'var(--meow-muted)')};
`;

const Buttons = styled.div`
  display: flex;
  gap: 10px;
  margin-top: 10px;
  flex-wrap: wrap;
`;

const Primary = styled.button`
  background: var(--meow-primary);
  color: #fff8e7;
  border: 2px solid var(--meow-primary);
  border-radius: 8px;
  padding: 9px 16px;
  font: inherit;
  cursor: pointer;

  &:disabled {
    background: var(--meow-muted);
    border-color: var(--meow-muted);
    cursor: not-allowed;
  }
`;

const Secondary = styled.button`
  background: var(--meow-background);
  color: var(--meow-text);
  border: 2px solid var(--meow-line);
  border-radius: 8px;
  padding: 9px 16px;
  font: inherit;
  cursor: pointer;
`;

export default function PostEditor({ initialContent, submitLabel, onSubmit, onCancel, submitting = false }) {
  const inputId = useId();
  const hintId = `${inputId}-hint`;
  const textareaRef = useRef(null);
  const [content, setContent] = useState(initialContent ?? '');

  const used = countCodePoints(content);
  const tooLong = used > MAX_POST_LENGTH;

  /** Puts an emoji where the caret is, then puts the caret back behind it. */
  function insertAtCaret(character) {
    const textarea = textareaRef.current;
    if (!textarea) {
      setContent((current) => current + character);
      return;
    }
    const start = textarea.selectionStart ?? content.length;
    const end = textarea.selectionEnd ?? content.length;
    const next = content.slice(0, start) + character + content.slice(end);
    setContent(next);
    // Wait for React to write the new value, then restore the caret position.
    requestAnimationFrame(() => {
      textarea.focus();
      const caret = start + character.length;
      textarea.setSelectionRange(caret, caret);
    });
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (tooLong || submitting) {
      return;
    }
    onSubmit(content);
  }

  return (
    <form onSubmit={handleSubmit}>
      <label className="visually-hidden" htmlFor={inputId}>
        Post text, up to {MAX_POST_LENGTH} characters
      </label>
      <Area
        id={inputId}
        ref={textareaRef}
        value={content}
        onChange={(event) => setContent(event.target.value)}
        placeholder="What is happening? Emoji and text share the same 280 characters."
        aria-describedby={hintId}
      />

      <Row>
        <EmojiBar onInsert={insertAtCaret} />
        <Counter id={hintId} $over={tooLong} aria-live="polite">
          {used}/{MAX_POST_LENGTH}
          {tooLong ? ' - too long' : ''}
        </Counter>
      </Row>

      <Buttons>
        <Primary type="submit" disabled={tooLong || submitting || content.trim() === ''}>
          {submitting ? 'Sending…' : submitLabel}
        </Primary>
        {onCancel && (
          <Secondary type="button" onClick={onCancel}>
            Cancel
          </Secondary>
        )}
      </Buttons>
    </form>
  );
}
