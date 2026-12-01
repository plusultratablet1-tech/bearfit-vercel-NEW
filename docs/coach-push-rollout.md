# Coach phone reminders — staged rollout

This change uses BearFit's existing PWA and service worker. It never clocks in, clocks out, completes a booking, changes a client balance, or approves payroll from a notification. Tapping a notification opens an authenticated coach page. Home retains a collapsed manual daily attendance control.

## Trigger defaults
- Start My Day: 15 minutes before the first assigned shift, only if no clock-in exists for the local date. For an active open-GPS arrangement without an assigned shift, use the first confirmed session.
- Upcoming session: during the 15 minutes before a confirmed session.
- Member arrival: within five minutes of a verified arrival for the current schedule revision.
- End My Day: when the last assigned shift ends and the coach is still clocked in. For an active open-GPS arrangement without a shift, use the last confirmed session. No inferred end reminder without an eligible schedule.

All day boundaries use Asia/Manila. The worker sends only generic text (no client name, package, payment, or location coordinates). A claim prevents repeated sends per device and event. This first implementation is at-most-once: transient push-provider errors are counted, not retried, to avoid duplicate reminders. Expired subscriptions are removed when the provider returns 404 or 410. Subscription records stop receiving reminders after 30 days without refresh.

## Before enabling real delivery
1. Test the branch and authenticated preview without push credentials. Confirm existing GPS controls still function and the notification settings remain unconfigured.
2. In an isolated Supabase test project, apply the migration using the normal migration process and validate the RPC grants, coach identity check, endpoint allowlist, deduplication and trigger windows using synthetic test records.
3. Generate a dedicated VAPID key pair using the official web-push package. Store the private key only in Supabase Edge secrets; publish the corresponding public key in the Vercel environment as NEXT_PUBLIC_COACH_PUSH_VAPID_PUBLIC_KEY and in Edge secrets as COACH_PUSH_VAPID_PUBLIC_KEY. Never commit the private key or service-role credentials. Use distinct keys and databases for test versus production.
4. Set Edge secrets COACH_PUSH_VAPID_PRIVATE_KEY and a random COACH_PUSH_CRON_SECRET (at least 32 characters). Deploy the coach-push Edge Function. Configure gateway authentication for the scheduler (if JWT verification is disabled, the function independently requires its dedicated secret header; never allow an unauthenticated worker call).
5. Enable pg_cron and pg_net in the intended project; they are not installed in the inspected production database. Store the scheduler secret securely in Vault and schedule an HTTPS POST once per minute to the function with x-coach-push-secret from Vault. Do not include secrets in source or scheduler logs. Check aggregate delivery counts and error logs without logging subscription endpoints.
6. Configure the public VAPID key in the matching Vercel environment and rebuild. Opt in from a compatible Android browser or an installed iPhone Home Screen web app. Confirm actual delivery with BearFit closed, locked-screen privacy, authenticated navigation, duplicate suppression, expired subscriptions, opt-out, logout and GPS verification. Test against synthetic records, not live client sessions.
7. Only after passing QA and user approval, provision production separately, enable the scheduled job and monitor aggregate counts. Rollback: disable the scheduler, remove public key from Vercel and revert the frontend release. No attendance or payment records should be affected.

## Limitations
Phone OS and browser determine appearance, notification actions, delivery delay and battery/focus restrictions. Web Push is opt-in per device and not guaranteed. The application does not silently track a coach's location. No cron schedule, credentials, production migration or live dispatch is enabled by this pull request.
