// src/__tests__/CatPage.test.jsx - Mochi's Corner: the pose machine is pure and
// pinned; the page renders a keyboard-operable cat, greets in order on click, and
// says in words what the cat is doing. Issue #30.

import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import CatPage, { GREETINGS, POSES, spawnPose, nextPose, poseDuration } from '../pages/CatPage.jsx';

// jsdom ships a matchMedia that reports nothing matches - which is exactly the
// "motion allowed" case the page should run its engine under.

const always = (v) => () => v;

describe('the pose machine', () => {
  it('starts the cat sitting, deterministically', () => {
    expect(spawnPose()).toBe('sit');
  });

  it('walks flip at the edges of the mat', () => {
    expect(nextPose('walk-left', 5, always(0.9))).toBe('walk-right');
    expect(nextPose('walk-right', 95, always(0.9))).toBe('walk-left');
  });

  it('walks sometimes stop and sit', () => {
    expect(nextPose('walk-right', 50, always(0.1))).toBe('sit');
    expect(nextPose('walk-right', 50, always(0.9))).toBe('walk-right');
  });

  it('naps wake into grooming or sitting', () => {
    expect(nextPose('nap', 50, always(0.2))).toBe('groom');
    expect(nextPose('nap', 50, always(0.8))).toBe('sit');
  });

  it('sitting fans out to every idle act', () => {
    expect(nextPose('sit', 50, always(0.05))).toBe('walk-left');
    expect(nextPose('sit', 50, always(0.2))).toBe('walk-right');
    expect(nextPose('sit', 50, always(0.4))).toBe('groom');
    expect(nextPose('sit', 50, always(0.6))).toBe('stretch');
    expect(nextPose('sit', 50, always(0.75))).toBe('nap');
    expect(nextPose('sit', 50, always(0.95))).toBe('sit');
  });

  it('alert always falls back to sitting', () => {
    expect(nextPose('alert', 50, always(0.0))).toBe('sit');
  });

  it('only ever answers with poses it knows', () => {
    for (const current of POSES) {
      for (const r of [0, 0.25, 0.5, 0.75, 0.99]) {
        expect(POSES).toContain(nextPose(current, 50, always(r)));
      }
    }
  });

  it('dwell times land in their stated bands', () => {
    expect(poseDuration('nap', always(0))).toBeGreaterThanOrEqual(4500);
    expect(poseDuration('nap', always(1))).toBeLessThanOrEqual(9000);
    expect(poseDuration('stretch', always(0))).toBeGreaterThanOrEqual(1200);
    expect(poseDuration('sit', always(0))).toBeLessThanOrEqual(5500);
  });
});

describe('Mochi\'s Corner', () => {
  it('names the cat and says what it is doing', () => {
    render(<CatPage />);
    expect(screen.getByRole('heading', { name: /Mochi/i })).toBeInTheDocument();
    expect(screen.getByText(/Mochi is sitting and thinking/i)).toBeInTheDocument();
  });

  it('the cat is one real button, named with its pose', () => {
    render(<CatPage />);
    const cat = screen.getByRole('button', { name: /Mochi the cat/i });
    expect(cat.getAttribute('aria-label')).toMatch(/sitting and thinking/);
  });

  it('a click earns the first greeting and an alert pose', () => {
    render(<CatPage />);
    fireEvent.click(screen.getByRole('button', { name: /Mochi the cat/i }));
    expect(screen.getByText(GREETINGS[0])).toBeInTheDocument();
    expect(screen.getByText(/Mochi is looking straight at you/i)).toBeInTheDocument();
  });

  it('clicks cycle the greetings in order, not at random', () => {
    render(<CatPage />);
    const cat = screen.getByRole('button', { name: /Mochi the cat/i });
    fireEvent.click(cat);
    fireEvent.click(cat);
    expect(screen.getByText(GREETINGS[1])).toBeInTheDocument();
  });
});
