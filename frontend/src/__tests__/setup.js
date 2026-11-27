// src/__tests__/setup.js - loaded by every Vitest file (see vite.config.js test.setupFiles).
import '@testing-library/jest-dom/vitest';

// Node 22+ defines a global localStorage that stays undefined unless the process
// gets --localstorage-file; inside the jsdom test environment it shadows the real
// one (window.localStorage reads back as undefined on Node 26). The editor only
// ever uses getItem/setItem/removeItem inside try/catch, so the suite gets an
// honest in-memory storage of exactly that shape instead of one that half-exists.
class TestStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { this.map.set(key, String(value)); }
  removeItem(key) { this.map.delete(key); }
  clear() { this.map.clear(); }
  key(i) { return [...this.map.keys()][i] ?? null; }
  get length() { return this.map.size; }
}
for (const name of ['localStorage', 'sessionStorage']) {
  Object.defineProperty(globalThis, name, { value: new TestStorage(), configurable: true, writable: true });
  if (typeof window !== 'undefined') {
    Object.defineProperty(window, name, { value: globalThis[name], configurable: true, writable: true });
  }
}

// The composer autosaves into localStorage; a test must never inherit another
// test's draft, so the store starts empty every time.
beforeEach(() => {
  localStorage.clear();
});
