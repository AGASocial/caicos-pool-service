# auth-email-callback Specification

## Purpose

Defines how the admin portal turns signup-confirmation and password-recovery email links into a signed-in session, and where it sends the user afterwards, whatever link format Supabase Auth uses.

## Requirements

### Requirement: Accept every email link format
The portal callback SHALL create a session from a URL fragment carrying `access_token` and `refresh_token` (implicit flow), from a `token_hash` with `type` in the query, or from a `code` in the query.

#### Scenario: Fragment tokens
- **WHEN** the callback opens with `#access_token=…&refresh_token=…&type=recovery`
- **THEN** the session is set from those tokens

#### Scenario: Token hash
- **WHEN** the callback opens with `?token_hash=…&type=recovery`
- **THEN** the server verifies the token and sets the session cookie

### Requirement: Route by link type
After a session is created, the callback SHALL send `recovery` links to `/{locale}/auth/reset-password` and `signup`, `email` or `magiclink` links to `/{locale}/onboarding`. Any other link without a type SHALL go to the sanitized `next` path.

#### Scenario: Recovery link
- **WHEN** a valid recovery link is opened
- **THEN** the user lands on `/{locale}/auth/reset-password` with a session

#### Scenario: Signup confirmation link
- **WHEN** a valid signup confirmation link is opened
- **THEN** the user lands signed in on `/{locale}/onboarding`

### Requirement: Expired or invalid links
The callback SHALL treat a Supabase error in the fragment or query (for example `error_code=otp_expired`), or a failed verification, as an expired link.

#### Scenario: Expired recovery link
- **WHEN** a recovery link carries `error=access_denied&error_code=otp_expired`
- **THEN** the user lands on `/{locale}/auth/reset-password` in the expired-link state

#### Scenario: Expired signup link
- **WHEN** a signup link is expired or already used
- **THEN** the user lands on `/{locale}/auth/login?error=link_expired` and sees "This confirmation link has expired or was already used."

### Requirement: Login forwards stray fragments
The login page SHALL forward a URL fragment that carries `access_token` or `error` to the callback, keeping the fragment, so links that fall back to the Site URL still complete.

#### Scenario: Link lands on the Site URL
- **WHEN** the login page opens with `#access_token=…&type=signup`
- **THEN** the browser goes to `/{locale}/auth/callback` with the same fragment and the user ends signed in on onboarding

### Requirement: Tokens stay out of the address bar and logs
The callback SHALL remove tokens from the URL as soon as it has read them and SHALL never log access tokens, refresh tokens or token hashes.

#### Scenario: Fragment cleared
- **WHEN** the callback reads tokens from the fragment
- **THEN** the address bar no longer shows the fragment

### Requirement: No open redirect
The callback SHALL accept only `en` or `es` as the locale and only same-site paths as `next`.

#### Scenario: Foreign next path
- **WHEN** the callback receives `next=//evil.example`
- **THEN** it redirects to the default locale home instead

#### Scenario: Unknown locale
- **WHEN** the callback receives `locale=xx`
- **THEN** it uses the `NEXT_LOCALE` cookie, or `es` if there is none
