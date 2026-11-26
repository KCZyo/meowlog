// =====================================================================================
// frontend/src/components/EmojiBar.jsx
// -------------------------------------------------------------------------------------
// Four text shortcuts, no emoji-picker library: the characters below are inserted into
// the textarea at the caret and stored as ordinary text inside the post.
// =====================================================================================

import styled from '@emotion/styled';

export const EMOJI_SHORTCUTS = [
  { name: 'cat', character: '🐱' },
  { name: 'sleepy', character: '😴' },
  { name: 'paw', character: '🐾' },
  { name: 'coffee', character: '☕' },
];

const Group = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
`;

const Hint = styled.span`
  font-size: 0.85rem;
  color: var(--meow-muted);
  margin-right: 4px;
`;

const Shortcut = styled.button`
  background: var(--meow-background);
  border: 2px solid var(--meow-line);
  border-radius: 8px;
  font-size: 1.15rem;
  line-height: 1;
  padding: 4px 9px;
  cursor: pointer;

  &:hover {
    border-color: var(--meow-accent);
    background: var(--meow-chip);
  }
`;

export default function EmojiBar({ onInsert }) {
  return (
    <Group role="group" aria-label="Emoji shortcuts">
      <Hint>Shortcuts:</Hint>
      {EMOJI_SHORTCUTS.map((shortcut) => (
        <Shortcut
          key={shortcut.name}
          type="button"
          onClick={() => onInsert(shortcut.character)}
          aria-label={`Insert the ${shortcut.name} emoji`}
          title={`Insert ${shortcut.name}`}
        >
          {shortcut.character}
        </Shortcut>
      ))}
    </Group>
  );
}
