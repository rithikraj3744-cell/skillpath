# Verified signup and career onboarding

## What changed

Email/password registration creates a Firebase account, then blocks the learning workspace until email verification succeeds. The user requests a six-digit email code and enters it on the verification page. Codes expire after 10 minutes, have five verification attempts, and can be requested once per 60 seconds, at most five times per hour per email. A shared daily cap limits signup emails to 100. Only an HMAC of the code is stored, never the plaintext code. Firestore preconditions prevent concurrent reuse. Verification is enforced by the API, not just the browser.

Already verified Firebase identities (including Google accounts whose email Firebase verifies) do not need a second email code. Existing unverified email accounts also complete verification once on their next login. Password recovery remains available before verification. Account creation itself is still performed by Firebase; unverified accounts cannot use protected SkillPath APIs.

After verification, learners without a saved career see the career explorer before their dashboard. Administrators retain access to seed an empty catalogue. The explorer shows every career in the live catalogue, including admin-added careers, descriptions, prerequisite-ordered skills, lesson objectives, practice activities, resource links, assessment rules, and weekly study pace. Four statistics are calculated from the catalogue: competency count, module count, unique resource count, and listed lesson hours. These are learning-path statistics, not salary, demand, or employment forecasts. The learner explicitly confirms a career. Existing users can reopen the explorer from Profile; career changes preserve scores.

## Configure before deployment

Reuse the existing password-recovery email settings in the Vercel project's server environment:

- `RESEND_API_KEY`: a Resend API key authorized to send transactional email.
- `RECOVERY_FROM_EMAIL`: a sender on your verified Resend domain, for example `SkillPath <noreply@your-domain.example>`.
- `RECOVERY_SECRET`: a cryptographically random secret of at least 32 characters. Keep it server-side. Do not rotate an existing recovery secret casually; it invalidates pending codes.
- Existing Firebase server configuration, including `FIREBASE_SERVICE_ACCOUNT_JSON`, must be valid. Its service account must be allowed to update Firebase Authentication users and access Firestore.

Keep Email/Password and Google enabled as appropriate in Firebase Authentication, with your website domain authorized. Keep the existing Firestore rules denying direct client access to server-owned collections. New server-only collections are `signupChallenges` and `signupLimits`; no client write access is needed. Do not place mail credentials or service-account keys in public JavaScript.

Check these settings before merging/deploying: if mail configuration is missing, unverified accounts deliberately remain blocked, with an actionable setup message. Existing verified accounts continue to work. Redeploy after changing Vercel environment variables. Do not paste secrets into chat or commit them.

## Validation

- `npm test`: 108 tests passed, including signup expiration, incorrect-code lockout, resend replacement and quotas, cross-user challenge rejection, concurrent single use, email changes, failed email/Firebase responses, authentication gating, and accurate career statistics for all 20 seed careers.
- `npm run build`: passed required-file verification.
- Browser QA used an isolated preview with mocked Firebase/email services: verification screen and send feedback, career search, career detail selection, and saving a career into the dashboard were checked. Production source contains no preview mocks.
- Live delivery and real Firebase verification require your deployed credentials and a real test inbox; they were not exercised in this workspace.

## Release

Apply this branch through its pull request, then let the existing Vercel project deploy it. Test a fresh email/password account end to end: request code, enter the received code, compare careers, choose a career, sign out, and return. Verify that a verified Google user goes straight to career onboarding. Confirm recovery and an existing learner's saved progress remain available.
