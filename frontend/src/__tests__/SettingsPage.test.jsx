// src/__tests__/SettingsPage.test.jsx - the two-factor switch. Review 2026-12-01,
// task 6: switching the factor OFF is a security downgrade, so the page must show
// a current-password field and hand that password to the API; switching ON must
// not bother with the field at all.

import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SettingsPage from '../pages/SettingsPage.jsx';
import * as api from '../api.js';

vi.mock('../api.js', () => ({
  changePassword: vi.fn(),
  sendPasswordCode: vi.fn(),
  setTwoFactor: vi.fn(),
}));

function renderPage(twoFactor) {
  render(
    <MemoryRouter>
      <SettingsPage user={{ id: 1, username: 'alex', role: 'user', twoFactor }} sessionLoaded />
    </MemoryRouter>
  );
}

beforeEach(() => {
  api.setTwoFactor.mockReset();
});

describe('SettingsPage two-factor switch', () => {
  it('shows a password field while the factor is on and sends the password when switching off', async () => {
    api.setTwoFactor.mockResolvedValue({ ok: true, twoFactor: false });
    renderPage(true);
    const field = screen.getByLabelText(/Confirm your current password/i);
    fireEvent.change(field, { target: { value: 'MeowLog2026!' } });
    fireEvent.click(screen.getByRole('button', { name: /Turn two-factor OFF/ }));
    await waitFor(() =>
      expect(api.setTwoFactor).toHaveBeenCalledWith(false, 'MeowLog2026!'),
    );
  });

  it('hides the password field when the factor is off, and switching on sends no password', async () => {
    api.setTwoFactor.mockResolvedValue({ ok: true, twoFactor: true });
    renderPage(false);
    expect(screen.queryByLabelText(/Confirm your current password/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Turn two-factor ON/ }));
    await waitFor(() => expect(api.setTwoFactor).toHaveBeenCalledWith(true, ''));
  });

  it('surfaces the server sentence when the password proof is wrong', async () => {
    api.setTwoFactor.mockRejectedValue(new Error('That is not your current password.'));
    renderPage(true);
    const field = screen.getByLabelText(/Confirm your current password/i);
    fireEvent.change(field, { target: { value: 'WrongButPlausible1!' } });
    fireEvent.click(screen.getByRole('button', { name: /Turn two-factor OFF/ }));
    expect(await screen.findByText('That is not your current password.')).toBeInTheDocument();
  });

  it('keeps the OFF button disabled while the password field is empty (follow-up)', () => {
    renderPage(true);
    const button = screen.getByRole('button', { name: /Turn two-factor OFF/ });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Confirm your current password/i), {
      target: { value: 'anything typed' },
    });
    expect(button).not.toBeDisabled();
  });
});
