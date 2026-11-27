// =====================================================================================
// frontend/src/components/StatusMessage.jsx
// -------------------------------------------------------------------------------------
// The loading / empty / error boxes the pages show instead of a list of posts. An error
// is never only a colour: it always carries an explanatory sentence and role="alert".
// =====================================================================================

import styled from '@emotion/styled';

const Box = styled.div`
  margin: 0 0 var(--meow-gap);
  padding: 14px 16px;
  border-radius: var(--meow-radius);
  border: 2px solid var(--meow-line);
  background: var(--meow-surface);

  /* Errors and notices arrive with a short slide so they catch the eye. */
  animation: meow-slide-in 0.22s ease-out;

  &.empty {
    border-style: dashed;
    color: var(--meow-muted);
  }

  &.error {
    border-color: var(--meow-error);
    color: var(--meow-error);
    font-weight: 600;
  }

  &.info {
    border-color: var(--meow-accent);
  }
`;

/**
 * variant: 'loading' | 'empty' | 'error' | 'info'
 * role: errors announce themselves politely (alert), the rest politely (status).
 */
export default function StatusMessage({ variant = 'info', children }) {
  const role = variant === 'error' ? 'alert' : 'status';
  return (
    <Box className={variant} role={role}>
      {children}
    </Box>
  );
}
