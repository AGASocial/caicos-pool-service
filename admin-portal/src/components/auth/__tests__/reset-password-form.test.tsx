/**
 * KAN-278 — password-recovery: Set a new password, Set-new-password without a recovery session.
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ResetPasswordForm } from '../reset-password-form';
import { supabase } from '@/lib/supabase';

const mockReplace = jest.fn();
jest.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
  Link: jest.requireActual('next/link').default,
}));

const auth = supabase.auth as unknown as {
  getUser: jest.Mock;
  signOut: jest.Mock;
  updateUser: jest.Mock;
};

describe('ResetPasswordForm', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    auth.updateUser = jest.fn().mockResolvedValue({ data: {}, error: null });
    auth.signOut.mockResolvedValue({ error: null });
    auth.getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
  });

  async function fill(password: string, confirm: string) {
    const user = userEvent.setup();
    await screen.findByLabelText('newPassword');
    await user.type(screen.getByLabelText('newPassword'), password);
    await user.type(screen.getByLabelText('confirmNewPassword'), confirm);
    await user.click(screen.getByRole('button', { name: 'saveNewPassword' }));
  }

  it('updates the password, signs out and opens login with the success banner', async () => {
    render(<ResetPasswordForm />);
    await fill('NewPassw0rd!', 'NewPassw0rd!');
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/auth/login?reset=success'));
    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'NewPassw0rd!' });
    expect(auth.signOut).toHaveBeenCalled();
  });

  it('rejects a password under 8 characters', async () => {
    render(<ResetPasswordForm />);
    await fill('short', 'short');
    expect(await screen.findByText('passwordMin8Error')).toBeInTheDocument();
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it('rejects a confirmation that does not match', async () => {
    render(<ResetPasswordForm />);
    await fill('NewPassw0rd!', 'Different1!');
    expect(await screen.findByText('passwordsDontMatch')).toBeInTheDocument();
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it('maps same_password to a translated message', async () => {
    auth.updateUser.mockResolvedValue({ data: null, error: { code: 'same_password', status: 422 } });
    render(<ResetPasswordForm />);
    await fill('OldPassw0rd!', 'OldPassw0rd!');
    expect(await screen.findByText('passwordSameAsOld')).toBeInTheDocument();
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it('shows the expired-link card without a session', async () => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error: null });
    render(<ResetPasswordForm />);
    expect(await screen.findByTestId('reset-link-expired')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'sendNewLink' })).toHaveAttribute('href', '/auth/forgot-password');
  });

  it('shows the expired-link card when the callback said so', async () => {
    render(<ResetPasswordForm linkExpired />);
    expect(screen.getByTestId('reset-link-expired')).toBeInTheDocument();
    expect(auth.getUser).not.toHaveBeenCalled();
  });
});
