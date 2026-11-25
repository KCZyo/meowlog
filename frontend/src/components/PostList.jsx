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

  async function confirmDeletion() {
    if (!marked) {
      return;
    }
    setBusy(true);
    setError('');
    try {
      await deletePost(marked.id);
      onDeleted(marked);
      setMarked(null);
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

      {posts.map((post) => (
        <PostCard key={post.id} post={post} user={user} onDelete={setMarked} />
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
