// =====================================================================================
// frontend/src/components/Composer.jsx
// -------------------------------------------------------------------------------------
// Sits near the top of the timeline. Creating a post is one API call; on success the
// parent prepends the new post, on failure the error is shown and the draft survives
// (PostEditor is only re-mounted after a successful send, which is what clears it).
// =====================================================================================

import { useEffect, useState } from 'react';
import styled from '@emotion/styled';
import PostEditor from './PostEditor.jsx';
import StatusMessage from './StatusMessage.jsx';
import { createPost, runAssist } from '../api.js';

const Panel = styled.section`
  background: var(--meow-surface);
  border: 2px solid var(--meow-line);
  border-radius: var(--meow-radius);
  padding: 16px;
  margin: 0 0 var(--meow-gap);
  transition: border-color 0.2s ease, box-shadow 0.2s ease,
    transform 0.2s ease;

  /* Focus expansion: while the visitor is writing, the panel lifts off the
     page. Only transform/opacity-level cues move (a 2px rise + shadow) -
     the box keeps its size, so nothing below jumps (layout stability is a
     Lighthouse metric we keep at 100). */
  &:focus-within {
    border-color: var(--meow-accent);
    box-shadow: 0 10px 26px var(--meow-shadow);
    transform: translateY(-2px);
  }
`;

export default function Composer({ onCreated, assistAvailable = false, draftOwnerId = null }) {
  const [draftKey, setDraftKey] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [online, setOnline] = useState(navigator.onLine);

  // Without a connection the composer says so instead of failing silently.
  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  async function send(content) {
    setSending(true);
    setError('');
    try {
      const post = await createPost(content);
      setDraftKey((key) => key + 1); // fresh, empty editor
      onCreated(post);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <Panel aria-label="Write a new post">
      <h2>New post</h2>
      {!online && <StatusMessage variant="info">You are offline - posting needs a connection.</StatusMessage>}
      {error && <StatusMessage variant="error">{error}</StatusMessage>}
      {/* draftSlot ties the autosaved draft to this composer instance: bumping
          draftKey after a successful send starts a fresh, empty slot. The owner id
          is part of the slot (review 2026-12-01, task 8) so two accounts sharing
          one computer never reopen each other's unsent text; logout clears every
          meowlog-draft-* key as well. */}
      <PostEditor
        key={draftKey}
        initialContent=""
        submitLabel="Post it"
        submitting={sending}
        onSubmit={send}
        draftSlot={draftOwnerId === null ? 'timeline' : `timeline-${draftOwnerId}`}
        onAssist={assistAvailable ? (text) => runAssist('shorten', text).then((result) => result.text) : null}
      />
    </Panel>
  );
}
