// =====================================================================================
// frontend/src/components/Avatar.jsx
// -------------------------------------------------------------------------------------
// Every microblog anchors a post to a face; MeowLog draws one without uploading any
// image (image upload stays out of scope). The disc shows the first letter of the
// username and a fill chosen deterministically from the name, so the same account
// always gets the same avatar with no new server state. All fills and inks are
// palette tokens that flip with the dark theme, so contrast stays the token
// system's problem, not this component's. The disc is decorative next to the
// visible handle, so assistive technology gets aria-hidden.
// =====================================================================================

import styled from '@emotion/styled';

// Fills chosen by name hash. Each entry carries its own ink token because the two
// palettes flip in opposite directions: on the light accent chip the ink is the dark
// on-accent token, while on the plain chip / hover fills the primary token is the
// readable colour in BOTH palettes (dark brown on cream, lifted tan on deep brown).
const FILLS = [
  { background: 'var(--meow-accent)', color: 'var(--meow-on-accent)' },
  { background: 'var(--meow-chip)', color: 'var(--meow-primary)' },
  { background: 'var(--meow-hover)', color: 'var(--meow-primary)' },
];

/** Same name, same slot, every time - a tiny string hash, no dependencies. */
export function avatarVariant(username) {
  let hash = 0;
  for (const ch of String(username)) {
    hash = (hash * 31 + ch.codePointAt(0)) % 997;
  }
  return hash % FILLS.length;
}

const Disc = styled.span`
  display: inline-grid;
  place-items: center;
  width: ${(props) => props.$size}px;
  height: ${(props) => props.$size}px;
  border-radius: 50%;
  border: 2px solid var(--meow-line);
  background: ${(props) => FILLS[props.$variant].background};
  color: ${(props) => FILLS[props.$variant].color};
  font-weight: 700;
  font-size: ${(props) => Math.round(props.$size * 0.45)}px;
  line-height: 1;
  text-transform: uppercase;
  flex: none;
`;

export default function Avatar({ username, size = 40 }) {
  const letter = String(username).trim().charAt(0) || '?';
  return (
    <Disc $size={size} $variant={avatarVariant(username)} aria-hidden="true" title={`@${username}`}>
      {letter}
    </Disc>
  );
}
