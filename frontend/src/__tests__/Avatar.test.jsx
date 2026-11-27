// src/__tests__/Avatar.test.jsx - the initials avatar: deterministic per name,
// always a disc with a letter, no images anywhere (image upload stays out of scope).

import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import Avatar, { avatarVariant } from '../components/Avatar.jsx';

describe('avatarVariant', () => {
  it('is deterministic - the same name always picks the same slot', () => {
    expect(avatarVariant('mia')).toBe(avatarVariant('mia'));
    expect(avatarVariant('tofu')).toBe(avatarVariant('tofu'));
  });

  it('stays inside the three palette fills', () => {
    for (const name of ['a', 'mia', 'tofu', 'alex', 'admin', 'x'.repeat(30)]) {
      const v = avatarVariant(name);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(3);
    }
  });
});

describe('Avatar', () => {
  it('shows the first letter and stays hidden from screen readers', () => {
    const { container } = render(<Avatar username="mia" />);
    const disc = container.firstElementChild;
    expect(disc).toHaveTextContent('m');
    expect(disc).toHaveAttribute('aria-hidden', 'true');
  });

  it('falls back to a question mark for an empty name', () => {
    const { container } = render(<Avatar username="  " />);
    expect(container.firstElementChild).toHaveTextContent('?');
  });
});
