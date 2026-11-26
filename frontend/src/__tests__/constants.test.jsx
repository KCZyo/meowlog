// src/__tests__/constants.test.jsx - the count shared with mb_strlen on the server.

import { describe, it, expect } from 'vitest';
import { countCodePoints, MAX_POST_LENGTH, MIN_PASSWORD_LENGTH } from '../constants.js';

describe('countCodePoints', () => {
  it('plain text counts characters', () => {
    expect(countCodePoints('meow')).toBe(4);
  });

  it('emoji are one character even though UTF-16 needs two units', () => {
    expect(countCodePoints('\u{1F43E}')).toBe(1);
    expect(countCodePoints('cat \u{1F43E}')).toBe(5);
  });

  it('matches the limits the server uses', () => {
    expect(MAX_POST_LENGTH).toBe(280);
    expect(MIN_PASSWORD_LENGTH).toBe(8);
  });
});
