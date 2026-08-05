# Task 4 Report — Authentication APIs and UI

## Status

Complete. Email/password authentication endpoints and the Korean login/signup UI are implemented without exposing server-only credentials.

## Files

- Added `app/api/auth/credentials.ts` with the shared JSON credentials schema (valid email, 12-character password minimum).
- Added signup, login, logout, and current-user route handlers under `app/api/auth/`.
- Added authenticated redirects for `app/(auth)/login/page.tsx`, `app/(auth)/signup/page.tsx`, and the protected root page.
- Added `components/auth-form.tsx` and Korean authentication styling in `app/globals.css`.
- Updated the root metadata and document language in `app/layout.tsx`.
- Added route-contract tests in `tests/auth-routes.test.ts`.

## Commit

- `feat: add email password authentication UI` (this Task 4 commit)

## Commands

- `npm test -- tests/auth-routes.test.ts` — red phase: failed as expected because the login route did not exist.
- `npm test -- tests/auth-routes.test.ts` — green phase: 8 tests passed.
- `npm test -- tests/auth-routes.test.ts && npm run lint` — 8 tests passed; ESLint passed.
- `git diff --check` — no whitespace errors.

## Self-review

- Successful signup/login calls `createSession`; validation, duplicate signup, invalid login, and other failed signup paths do not.
- Login returns one generic 401 error for unknown users and incorrect passwords.
- Routes return only user metadata, never passwords, tokens, or server environment values.
- Auth pages redirect authenticated users to `/`; the current protected root page redirects unauthenticated users to `/login`.
- The client form disables controls while pending, displays server errors, and replaces the route with `/` after success.

## Concerns

None for Task 4. The inspection workflow and its authenticated pages remain scheduled for later tasks.
