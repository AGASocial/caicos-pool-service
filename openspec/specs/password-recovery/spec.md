# password-recovery Specification

## Purpose

Lets owners and admins who forgot their password get back into the admin portal by themselves: they request a reset link by email and choose a new password from that link.

## Requirements

### Requirement: Forgot-password entry on login
The login page SHALL show a "Forgot password?" link (es: "¿Olvidaste tu contraseña?") on the password label row that opens `/{locale}/auth/forgot-password`.

#### Scenario: Link opens the forgot-password screen
- **WHEN** a signed-out user on `/{locale}/auth/login` clicks "Forgot password?"
- **THEN** the browser navigates to `/{locale}/auth/forgot-password` in the same locale

### Requirement: Request a reset link
The system SHALL accept an email on the forgot-password screen and ask Supabase Auth to send a recovery email whose link returns to the portal callback with `type=recovery` and the user's locale.

#### Scenario: Valid email requests a link
- **WHEN** the user submits a valid email
- **THEN** the system requests a recovery email with a redirect to `{origin}/{locale}/auth/callback?type=recovery`
- **AND** the screen shows "Check your email" with the neutral message

#### Scenario: Invalid email format
- **WHEN** the user submits text that is not an email address
- **THEN** the screen shows "Please enter a valid email address" and sends nothing

### Requirement: Neutral confirmation
The system SHALL show the same confirmation whether or not the account exists and whether or not Supabase throttles the address. Only an invalid format or the portal's own per-IP limit (20 requests per 60 s) shows an error.

#### Scenario: Unknown email
- **WHEN** the user submits an email with no account
- **THEN** the response and screen are identical to a known email

#### Scenario: Supabase email rate limit
- **WHEN** Supabase rejects the request because of an email rate limit or per-user cooldown
- **THEN** the screen still shows the neutral confirmation

#### Scenario: Portal IP limit exceeded
- **WHEN** one IP exceeds 20 requests in 60 s
- **THEN** the request is rejected with HTTP 429 and the screen shows "Too many attempts. Try again in a minute."

### Requirement: Resend cooldown
After a request, the "Resend link" button SHALL stay disabled for 60 seconds with a visible countdown.

#### Scenario: Countdown then enabled
- **WHEN** the confirmation is shown
- **THEN** "Resend link in {seconds} s" counts down from 60 and the button becomes enabled at 0

### Requirement: Set a new password
The set-new-password screen SHALL let a user with a recovery session choose a password of 8 to 100 characters, entered twice. On success the system SHALL sign the user out and open login with a success banner.

#### Scenario: Password updated
- **WHEN** a user with a recovery session submits a valid password and a matching confirmation
- **THEN** the password is updated, the session is signed out, and `/{locale}/auth/login?reset=success` shows "Password updated. Sign in with your new password."

#### Scenario: Password too short
- **WHEN** the new password has fewer than 8 characters
- **THEN** the screen shows "Password must be at least 8 characters" and nothing is updated

#### Scenario: Confirmation does not match
- **WHEN** the confirmation differs from the new password
- **THEN** the screen shows "Passwords don't match" and nothing is updated

#### Scenario: Same as the current password
- **WHEN** Supabase rejects the new password because it equals the current one
- **THEN** the screen shows "Choose a password different from your current one."

### Requirement: Set-new-password without a recovery session
The set-new-password screen SHALL show the expired-link state when there is no session, with a way to request a new link.

#### Scenario: Direct visit or expired link
- **WHEN** a user opens `/{locale}/auth/reset-password` with no session
- **THEN** the screen shows "This link has expired or was already used." and a "Send a new link" button that opens the forgot-password screen

### Requirement: Bilingual copy
Every string on the forgot-password and set-new-password screens SHALL come from the en/es message files, with the same keys in both.

#### Scenario: Spanish locale
- **WHEN** the user opens the screens under `/es/`
- **THEN** all labels, buttons, errors and confirmations are in Spanish
