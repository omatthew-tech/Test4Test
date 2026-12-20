# Create and claim a recording test

## From the homepage to Earn

Home and New app open the same creator at `/submit`. Start with the public link, then write one to five tasks or ask for three suggestions. The service reads public page text and suggests a short name and description even for manual tasks. Edit tasks in **Instructions** and app details and links in **Review**. Choose **Back** to change tasks before publishing. When analysis fails, finish manually or retry. Only **Create my test** publishes anything.

The version 3 browser draft keeps the current step, links, task text, owner, last analyzed URL and publication request ID for seven days. **Continue draft** reopens it. Older drafts and pending email verifications still use their existing keys. A retry with the same request ID and owner returns the original test and slug.

A visitor becomes an anonymous Supabase founder at publication. The success screen immediately offers the share URL. **Skip for now** goes to Earn. Guests have one test per identity and can edit, invite testers, earn credits and watch unlocked recordings in the original browser. Clearing site data or losing the session before verification can permanently remove access. A different browser can find a public link, but cannot claim the test.

**My tests** shows the owner's newest tests first. **My reviews** opens work completed for others. Public search returns at most 20 live, unclaimed matches with the app name, domain and share slug. Search results never grant management access. Existing links to individual recordings and feedback keep working.

## Email and ownership

- New email addresses use [Supabase anonymous conversion](https://supabase.com/docs/guides/auth/auth-anonymous/convert). Verifying the email change keeps the original user ID and history.
- For an existing founder, the second sign-in stays in memory until the owner confirms the transfer. The claim service validates both tokens. The database checks session IDs, founder roles and account status and locks both accounts. The guest test replaces the current Earn selection. Earlier live links stay available.
- Existing responses, transcripts and clips follow the test. A pair of ledger adjustments transfers the remaining balance. Matching unlocks and offsets preserve paid access without charging twice. Repeating a successful transfer cannot move the credits twice.
- A merge stops if either account tested the other’s app or both reviewed the same test. This prevents self-reviews and duplicate credit. Both accounts retain their work. The guest can claim with a new address.
- Completions recorded during guest ownership remain excluded from email delivery, including retries after a claim. Subsequent completions use the existing notification preferences.

## Rollout

1. Start with an isolated Supabase staging project. Compare its migration history with the repository, especially `20260827160454_separate_earn_selection_from_link_availability.sql`. Inspect any accounts with multiple open, live tests before adding the unique index. Check older paused rows and moderation reports before deciding whether to restore an old link.
2. Apply [the guest recording migration](../supabase/migrations/20261217185342_guest_recording_tests.sql) after the existing recording, share link, ledger, notification, moderation, chat and Earn migrations. It removes the legacy one-live-test trigger and index if present and enforces one Earn selection per founder. It leaves existing paused tests alone. Verify the active Earn query, ranking and test-back target all use `is_open_for_more_tests`. Keep the private schema out of exposed API schemas.
3. In Auth, enable [anonymous sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous), email signups and confirmations. Use six digits. The [local templates](../supabase/templates/) include `{{ .Token }}` for verification. Apply the same [Supabase email template variables](https://supabase.com/docs/guides/auth/auth-email-templates) to Change Email Address, Magic Link and Confirm Signup in the hosted dashboard. Keep the existing Profile confirmation link. Check anonymous sign-in rate limits. Local configuration allows 30 per IP per hour. Avoid automatic purging of anonymous identities with active guest tests.
4. Deploy `claim-guest-test`, `send-test-results-notification` and `send-test-back-reminders` with the repository function settings. See the separate drafting setup below.
5. Deploy the web build after the services are ready. Keep fixture mode off. If rollout must stop, preserve existing sessions, the claim route, recording access, ledger and live slugs. Disabling new anonymous sign-ins can pause guest creation without dropping guest data.

## AI drafting

Apply the [draft request budget](../supabase/migrations/20261217223659_isolate_draft_request_budget.sql) before deploying `generate-test-draft` with its configured import map. This service can run independently of guest registration and publishing. It checks the project API key before sign-in and allows 15 attempts per hashed client IP per clock hour.

Keep `OPENAI_API_KEY` and the Supabase service credentials server-side. Drafting uses `gpt-5.4-mini` by default. Set `OPENAI_DRAFT_MODEL` to override it for this function only. The model must support structured output via the Responses API.

By default the draft endpoint accepts `APP_BASE_URL` and the Vite preview origins `http://localhost:5173` and `http://127.0.0.1:5173`. A comma-separated `CREATOR_ALLOWED_ORIGINS` replaces the defaults for all creator endpoints. Check the gateway forwards the correct client IP.

## Verification

Run `npm test -- --maxWorkers=4`, the Playwright guest journeys and accessibility checks, `npm run build`, `npm run test:production` and `npm run ds:check`. Test the draft service with `deno test --config supabase/functions/generate-test-draft/deno.json --allow-env --allow-read supabase/functions/generate-test-draft/`. The local SQL tests exercise PostgreSQL functions with a simulated Auth schema and recording upload metadata. The production-build browser tests intercept Supabase requests.

In staging, verify the following with test mailboxes and non-sensitive recordings.

- Use a reachable public page, a login wall and an unavailable page. Check manual task preservation, replacement confirmation, editing, refresh, clipboard denial, keyboard use and both 390 × 844 and 1440 × 900 layouts.
- Publish from two tabs in one browser. Confirm one guest test, one permanent URL and immediate Earn visibility from a different account. Check search and direct API access from another browser. Confirm that it cannot view private recordings, edit or claim the test.
- Submit a real screen-and-microphone recording through the shared URL. Check playback and that no completion email is sent. Complete a different eligible test as the guest, verify one approved credit, and open an Earn response. Confirm that a second view costs nothing.
- Test both email paths, including invalid codes, cancellation, an expired session, a banned or tester-only destination and a repeated merge. Confirm the latest Earn selection, both share links, previous recordings, prior unlocks and summed remaining credit balance. Verify playback from a second device after signing in. Check a fresh completion sends a single email.
