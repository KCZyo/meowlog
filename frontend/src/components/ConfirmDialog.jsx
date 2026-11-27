// =====================================================================================
// frontend/src/components/ConfirmDialog.jsx
// -------------------------------------------------------------------------------------
// Delete asks first. Rendered as a real dialog: role="dialog", aria-modal, a title the
// dialog is labelled by, focus moved to the confirm button, Escape cancels and the
// buttons are ordinary labelled push buttons.
// =====================================================================================

import { useEffect, useRef } from 'react';
import styled from '@emotion/styled';

const Backdrop = styled.div`
  position: fixed;
  inset: 0;
  background: var(--meow-overlay);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--meow-gap);
  z-index: 20;
  animation: meow-backdrop-in 0.18s ease-out;
`;

const Dialog = styled.div`
  background: var(--meow-surface);
  border: 2px solid var(--meow-primary);
  border-radius: var(--meow-radius);
  padding: 20px;
  max-width: 26rem;
  box-shadow: 0 12px 30px var(--meow-overlay);
  /* Springs in with a slight overshoot - the dialog announces itself. */
  animation: meow-dialog-in 0.28s cubic-bezier(0.34, 1.56, 0.64, 1);
`;

const Buttons = styled.div`
  display: flex;
  gap: 10px;
  margin-top: 14px;
  flex-wrap: wrap;
`;

const buttonBase = `
  border-radius: 8px;
  border: 2px solid var(--meow-primary);
  padding: 8px 14px;
  cursor: pointer;
  font: inherit;
`;

const Confirm = styled.button`
  ${buttonBase}
  background: var(--meow-error);
  border-color: var(--meow-error);
  color: var(--meow-on-primary);
`;

const Cancel = styled.button`
  ${buttonBase}
  background: var(--meow-background);
  border-color: var(--meow-line);
`;

export default function ConfirmDialog({ open, title, description, confirmLabel, onConfirm, onCancel }) {
  const confirmRef = useRef(null);

  // Move focus into the dialog when it opens, and let Escape cancel it.
  useEffect(() => {
    if (!open) {
      return undefined;
    }
    confirmRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        onCancel();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onCancel]);

  if (!open) {
    return null;
  }

  return (
    <Backdrop onClick={onCancel}>
      <Dialog role="dialog" aria-modal="true" aria-labelledby="confirm-title" onClick={(event) => event.stopPropagation()}>
        <h2 id="confirm-title">{title}</h2>
        <p>{description}</p>
        <Buttons>
          <Confirm ref={confirmRef} type="button" onClick={onConfirm}>
            {confirmLabel}
          </Confirm>
          <Cancel type="button" onClick={onCancel}>
            Cancel
          </Cancel>
        </Buttons>
      </Dialog>
    </Backdrop>
  );
}
