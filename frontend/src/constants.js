// frontend/src/constants.js
// Two values shared by several components, so the limit can never drift apart.

/** Longest allowed post, counted in Unicode code points (emoji count as one). */
export const MAX_POST_LENGTH = 280;

/**
 * Counts code points the same way the server does with mb_strlen($text,'UTF-8'):
 * spreading a string into an array splits it into code points, not UTF-16 units.
 */
export function countCodePoints(text) {
  return [...text].length;
}
