// src/__tests__/SignInForm.test.jsx - client-side basics run before the network,
// the API's error sentence is shown as-is, and a failed sign-in never clears what
// the user typed. Issue #16.

import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SignInForm from '../components/SignInForm.jsx';
import * as api from '../api.js';

vi.mock('../api.js', () => ({ login: vi.fn() }));

function renderForm(onSignedIn = () => {}) {
  render(
    <MemoryRouter>
      <SignInForm onSignedIn={onSignedIn} />
    </MemoryRouter>
  );
}

// A block body matters here: mockReset() returns the spy itself, and Vitest
// would register a hook's returned function as a cleanup - calling login again.
beforeEach(() => {
  api.login.mockReset();
});

describe('SignInForm', () => {
  it('asks for both fields without calling the API', async () => {
    renderForm();
    fireEvent.submit(document.querySelector('form'));
    expect(await screen.findByText(/fill in both/)).toBeInTheDocument();
    expect(api.login).not.toHaveBeenCalled();
  });

  it('signs in and hands the user object to the parent', async () => {
    api.login.mockResolvedValue({ user: { username: 'mia' } });
    const onSignedIn = vi.fn();
    renderForm(onSignedIn);
    fireEvent.change(screen.getByLabelText(/Email address/), { target: { value: 'mia@meowlog.example' } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'MeowLog2026!' } });
    fireEvent.submit(document.querySelector('form'));
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith({ username: 'mia' }));
    expect(api.login).toHaveBeenCalledWith('mia@meowlog.example', 'MeowLog2026!');
  });

  it('shows the server sentence and keeps the typed email', async () => {
    api.login.mockImplementation(() => Promise.reject(new Error('That email and password do not match.')));
    renderForm();
    fireEvent.change(screen.getByLabelText(/Email address/), { target: { value: 'mia@meowlog.example' } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'wrong' } });
    fireEvent.submit(document.querySelector('form'));
    expect(await screen.findByText('That email and password do not match.')).toBeInTheDocument();
    expect(screen.getByLabelText(/Email address/)).toHaveValue('mia@meowlog.example');
  });

  it('links to the register page', () => {
    renderForm();
    expect(screen.getByRole('link', { name: 'Create one here' })).toHaveAttribute('href', '/register');
  });
});
