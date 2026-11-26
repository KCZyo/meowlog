// =====================================================================================
// frontend/src/components/PostEditor.jsx
// -------------------------------------------------------------------------------------
// The textarea plus emoji shortcuts plus the live counter. Used by the composer on the
// timeline (to create) and by /p/:id/edit (to save), so the counting rules live in one
// place. The counter counts code points - [...text].length - exactly like mb_strlen on
// the server, and a draft longer than 280 blocks the submit button.
//
// Two extras live here, both driven by the same count:
//   - a circular progress ring around the remaining budget (goes red when over);
//   - draft autosave: the composer passes draftKey as a storage slot, and whatever is
//     typed survives a reload (localStorage). The saved copy is cleared on send.
// =====================================================================================

import { useEffect, useId, useRef, useState } from 'react';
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
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
  color: ${({ $over }) => ($over ? 'var(--meow-error)' : 'var(--meow-muted)')};
`;

// Circular ring around the remaining budget: the stroke walks the circle as the
// draft fills up, and flips to the error colour past 280. Purely decorative -
// the same numbers sit next to it as text, which is what screen readers read.
const Ring = styled.svg`
  flex: none;

  circle {
    fill: none;
    stroke-width: 4;
  }
  .track {
    stroke: var(--meow-line);
  }
  .arc {
    stroke: ${({ $over }) => ($over ? 'var(--meow-error)' : 'var(--meow-accent)')};
    stroke-linecap: round;
    transform: rotate(-90deg);
    transform-origin: center;
    transition: stroke-dashoffset 120ms ease-out;
  }
`;

const Buttons = styled.div`
  display: flex;
  gap: 10px;
  margin-top: 10px;
  flex-wrap: wrap;
`;

const Primary = styled.button`
  background: var(--meow-primary);
  color: var(--meow-on-primary);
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

export default function PostEditor({ initialContent, submitLabel, onSubmit, onCancel, submitting = false, draftSlot = null, onAssist = null }) {
  const inputId = useId();
  const hintId = `${inputId}-hint`;
  const textareaRef = useRef(null);
  const storageKey = draftSlot ? `meowlog-draft-${draftSlot}` : null;

  // A brand-new composer (storageKey set) reopens whatever was typed before a reload
  // or an accidental tab close; edit forms keep using the post's own text.
  const [content, setContent] = useState(() => {
    if (storageKey) {
      try {
        const saved = localStorage.getItem(storageKey);
        if (typeof saved === 'string' && saved !== '') return saved;
      } catch {
        /* storage blocked (private mode) - a plain empty editor is fine */
      }
    }
    return initialContent ?? '';
  });

  // MeowAssist: when the parent wires onAssist (an async fn text -> shorter text),
  // a third button asks the model; the draft is replaced only on success, and any
  // failure just shows a note - the draft itself always survives.
  const [assisting, setAssisting] = useState(false);
  const [assistNote, setAssistNote] = useState('');

  async function handleAssist() {
    if (!onAssist || assisting || content.trim() === '') return;
    setAssisting(true);
    setAssistNote('');
    try {
      const shorter = await onAssist(content);
      if (typeof shorter === 'string' && shorter.trim() !== '') setContent(shorter);
    } catch (problem) {
      setAssistNote(problem.message);
    } finally {
      setAssisting(false);
    }
  }

  const used = countCodePoints(content);
  const tooLong = used > MAX_POST_LENGTH;

  // Keep the stored copy in step with every keystroke; remove it once empty.
  useEffect(() => {
    if (!storageKey) return;
    try {
      if (content === '') localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, content);
    } catch {
      /* see above */
    }
  }, [storageKey, content]);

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
    if (storageKey) {
      try {
        localStorage.removeItem(storageKey);
      } catch {
        /* the parent remounts the editor after a successful send anyway */
      }
    }
    onSubmit(content);
  }

  return (
    <form onSubmit={handleSubmit} data-testid="post-editor">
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
          <Ring width="26" height="26" viewBox="0 0 26 26" aria-hidden="true" $over={tooLong}>
            <circle className="track" cx="13" cy="13" r="10.5" />
            <circle
              className="arc"
              cx="13"
              cy="13"
              r="10.5"
              strokeDasharray={2 * Math.PI * 10.5}
              strokeDashoffset={2 * Math.PI * 10.5 * Math.min(used / MAX_POST_LENGTH, 1)}
            />
          </Ring>
          {used}/{MAX_POST_LENGTH}
          {tooLong ? ' - too long' : ''}
        </Counter>
      </Row>

      <Buttons>
        <Primary type="submit" disabled={tooLong || submitting || content.trim() === ''}>
          {submitting ? 'Sending…' : submitLabel}
        </Primary>
        {onAssist && (
          <Secondary type="button" onClick={handleAssist} disabled={assisting || content.trim() === ''}>
            {assisting ? 'Thinking…' : 'Shorten with MeowAssist'}
          </Secondary>
        )}
        {onCancel && (
          <Secondary type="button" onClick={onCancel}>
            Cancel
          </Secondary>
        )}
      </Buttons>
      {assistNote && (
        <p role="status" style={{ color: 'var(--meow-muted)', marginTop: 8 }}>
          {assistNote}
        </p>
      )}
    </form>
  );
}
