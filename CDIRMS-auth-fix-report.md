# CDIRMS Signup Email Fix Report

## Root cause

Supabase Auth is using the built-in email service. The CDIRMS project has **Confirm email enabled**, **custom SMTP disabled**, and the email-send rate limit set to **2 emails/hour**. Auth logs show repeated `429` responses on `POST /signup` with `429: email rate limit exceeded`.

## Supabase settings inspected

| Setting | Current value | Change made | Recommended next value |
|---|---|---|---|
| Email provider | Enabled | None | Keep enabled |
| Allow new users to sign up | Enabled | None | Keep enabled |
| Confirm email | Enabled | None | Keep enabled after SMTP is working |
| Custom SMTP | Disabled | None | Enable and configure Brevo/Resend/Gmail in the dashboard |
| Rate limit for sending emails | 2/hour | None | Raise to a sensible value such as 30/hour after custom SMTP is configured |

The visible account `allenedrick1221@gmail.com` is unconfirmed and has no last sign-in. It was not manually confirmed because the stuck community test email was not identified.

## Frontend changes

Implemented on branch `fix/signup-email-errors`:

- Friendly rate-limit message: “Too many sign-up emails right now. Please try again in a few minutes.”
- Duplicate-account message and automatic switch to sign-in.
- Minimum-password feedback: “Password must be at least 8 characters.”
- Unconfirmed-email guidance with a **Resend confirmation email** button using `supabase.auth.resend({ type: "signup", email })`.
- Visible 60-second cooldowns on signup and resend actions.
- Clear post-signup message: “Check your inbox at <email> to confirm your CDIRMS account.”
- Added a non-destructive `public.profiles.email` text column and backfilled the existing profile from `auth.users.email` (`ianbesina@gmail.com`).
- Updated the authenticated profile query and header badge so the user's email is visible in the CDIRMS app.
- Added a secure Change Password form that re-authenticates the current session and calls `supabase.auth.updateUser({ password })`; no password is stored in or selected from `public.profiles`.
- No secrets, service-role keys, SMTP credentials, or unrelated files added.

Validation passed:

- `node --check script.js`
- `git diff --check`
- Supabase verification: `public.profiles.email` exists and the existing profile row contains the Auth email.

## Pull request

https://github.com/allenedrick1221-creator/CDIRMS/pull/1

## Still pending

1. Identify the exact stuck community test email. If it is the visible unconfirmed account, manually confirm it in Supabase Auth > Users.
2. Choose an SMTP provider and enter its credentials directly in Supabase Dashboard > Authentication > Emails > SMTP Settings. Do not put the password in chat or code.
3. After SMTP works, raise the email-send rate limit, verify Site URL and Redirect URLs, update the Confirm signup and Reset password templates while preserving `{{ .ConfirmationURL }}`, and keep Confirm email enabled.
4. Run the end-to-end signup, confirmation, profile-role, and forgot-password tests with a real inbox. No test inbox was supplied, so these tests were not run.

## Profile email note

The `email` column is populated for existing profile rows by the migration. There was no existing profile-creation trigger or client-side profile insert path in this project, so future profile rows should be created with `email` populated from the matching Auth user if profile provisioning is added later.
