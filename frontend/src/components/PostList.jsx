// =====================================================================================
// frontend/src/components/PostList.jsx
// -------------------------------------------------------------------------------------
// Renders posts and owns the delete flow: "Delete" opens ConfirmDialog, the API call
// only happens after the visitor confirms, and a failed call is explained in words.
// The pages stay short because they only have to react to onDeleted.
// =====================================================================================

import { useState } from 'react';
import PostCard from './PostCard.jsx';
import ConfirmDialog from './ConfirmDialog.jsx';
import StatusMessage from './StatusMessage.jsx';
import { deletePost } from '../api.js';

export default function PostList({ posts, user, onDeleted }) {
  const [marked, setMarked] = useState(null); // the post the visitor wants to delete
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // The id whose card is playing its exit animation (delete: fade first, then
  // the card leaves the list). Presentation only - the API call is not delayed.
  const [fadingId, setFadingId] = useState(null);

  async function confirmDeletion() {
    if (!marked) {
      return;
    }
    setBusy(true);
    setError('');
    try {
      await deletePost(marked.id);
      // Let the card fade out (0.18s, flattened for reduced-motion users by
      // global.css) before it unmounts, so the removal reads as motion, not a
      // page glitch.
      setFadingId(marked.id);
      window.setTimeout(() => {
        setFadingId(null);
        onDeleted(marked);
        setMarked(null);
      }, 200);
    } catch (problem) {
      setError(`The post could not be deleted: ${problem.message}`);
      setMarked(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {error && <StatusMessage variant="error">{error}</StatusMessage>}

      {posts.map((post, index) => (
        <PostCard
          key={post.id}
          post={post}
          user={user}
          onDelete={setMarked}
          removing={post.id === fadingId}
          // Cascade: the first few cards stagger 60 ms apart so a freshly
          // loaded timeline unrolls instead of appearing all at once. Past
          // the sixth card the delay stops - long lists stay snappy.
          css={{ animationDelay: `${Math.min(index, 5) * 0.06}s` }}
        />
      ))}

      <ConfirmDialog
        open={marked !== null}
        title="Delete this post?"
        description={
          marked
            ? `"${marked.content.slice(0, 80)}${marked.content.length > 80 ? '…' : ''}" will be gone for good.`
            : ''
        }
        confirmLabel={busy ? 'Deleting…' : 'Yes, delete it'}
        onConfirm={confirmDeletion}
        onCancel={() => setMarked(null)}
      />
    </>
  );
}
