// frontend/src/constants.js
// Two values shared by several components, so the limit can never drift apart.

/** Shortest allowed password - the server asks for the same eight bytes. */
export const MIN_PASSWORD_LENGTH = 8;

/** Longest allowed post, counted in Unicode code points (emoji count as one). */
export const MAX_POST_LENGTH = 280;

/**
 * Counts code points the same way the server does with mb_strlen($text,'UTF-8'):
 * spreading a string into an array splits it into code points, not UTF-16 units.
 */
export function countCodePoints(text) {
  return [...text].length;
}
