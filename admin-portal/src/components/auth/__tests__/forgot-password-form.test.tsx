/**
 * KAN-278 — password-recovery: Request a reset link, Neutral confirmation, Resend cooldown.
 */
import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ForgotPasswordForm } from '../forgot-password-form';

describe('ForgotPasswordForm', () => {
  const mockFetch = global.fetch as jest.Mock;

  beforeEach(() => {
    mockFetch.mockReset();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows a validation error for an invalid email and sends nothing', async () => {
    const user = userEvent.setup();
    render(<ForgotPasswordForm />);
    await user.type(screen.getByLabelText('email'), 'not-an-email');
    await user.click(screen.getByRole('button', { name: 'sendResetLink' }));
    expect(await screen.findByText('invalidEmailAddress')).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('posts the email and locale, then shows the neutral confirmation', async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ok: true }) });
    const user = userEvent.setup();
    render(<ForgotPasswordForm />);
    await user.type(screen.getByLabelText('email'), 'owner@example.com');
    await user.click(screen.getByRole('button', { name: 'sendResetLink' }));

    expect(await screen.findByTestId('reset-email-sent')).toBeInTheDocument();
    expect(screen.getByText('resetEmailSentBody')).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith('/api/auth/forgot-password', expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({ email: 'owner@example.com', locale: 'en' });
  });

  it('shows "too many attempts" on our IP limit', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 429, json: async () => ({}) });
    const user = userEvent.setup();
    render(<ForgotPasswordForm />);
    await user.type(screen.getByLabelText('email'), 'owner@example.com');
    await user.click(screen.getByRole('button', { name: 'sendResetLink' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('tooManyAttempts');
    expect(screen.queryByTestId('reset-email-sent')).not.toBeInTheDocument();
  });

  it('keeps resend disabled for 60 s, then enables it', async () => {
    jest.useFakeTimers();
    mockFetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ok: true }) });
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    render(<ForgotPasswordForm />);
    await user.type(screen.getByLabelText('email'), 'owner@example.com');
    await user.click(screen.getByRole('button', { name: 'sendResetLink' }));
    await screen.findByTestId('reset-email-sent');

    const resend = screen.getByRole('button', { name: 'resendLinkIn' });
    expect(resend).toBeDisabled();

    for (let i = 0; i < 60; i++) {
      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
    }
    await waitFor(() => expect(screen.getByRole('button', { name: 'resendLink' })).toBeEnabled());
  });
});
